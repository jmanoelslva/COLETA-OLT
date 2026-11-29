"""Parsers da CLI Intelbras OLT 4840E (EPON, V100R001B01D001P007SP6) — testados
com saídas reais anonimizadas em tests/fixtures/epon_*.txt. Ver NOTAS_INTELBRAS_EPON.md.
"""

from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone

from ..cdata.parsers import ErroCli

_ERRO = re.compile(r"^\s*(%\s*(?:Unrecognized|Incomplete|Invalid|Ambiguous|Error).*)$", re.I | re.M)


def checar_erro(saida: str) -> None:
    m = _ERRO.search(saida)
    if m:
        raise ErroCli(m.group(1).strip())


def _limpar(saida: str) -> str:
    return saida.replace("\r", "")


def sn_mac(mac: str) -> str:
    """MAC da ONU → serial no formato do Controllr (12 hex maiúsculos)."""
    return mac.replace(":", "").upper()


# ------------------------------------------------------------------ ONUs

_LINHA_STATUS = re.compile(
    r"^(?P<slot>\d+)/(?P<porta>\d+)/(?P<onu>\d+)\s+(?P<mac>[0-9a-fA-F:]{17})\s+(?P<dist>\d+|-)\s+"
    r"(?P<reg>\d\d/\d\d/\d\d \d\d:\d\d:\d\d|-)\s+(?P<tipo>\S+)\s+(?:(?P<sw>\S+)\s+)?(?P<estado>Up|Down)\s*$",
    re.I,
)


def onus_status(saida: str) -> tuple[list[dict], dict | None]:
    """`show onu-status` (todas as PONs) → (ONUs, totais). RegisterTime vem como aa/mm/dd."""
    checar_erro(saida)
    texto = _limpar(saida)
    out = []
    for linha in texto.splitlines():
        m = _LINHA_STATUS.match(linha.strip())
        if not m:
            continue
        online = m["estado"].lower() == "up"
        reg = datetime.strptime(m["reg"], "%y/%m/%d %H:%M:%S") if m["reg"] != "-" else None
        out.append({
            "porta": int(m["porta"]), "onu_id": int(m["onu"]), "sn": sn_mac(m["mac"]),
            "run_state": "online" if online else "offline",
            "distancia_m": int(m["dist"]) if m["dist"] != "-" else None,
            "registro_local": reg, "versao": m["sw"] if m["sw"] not in (None, "-") else None,
        })
    t = re.search(r"Total onu entries:\s*(\d+)", texto)
    o = re.search(r"onu online\s*:\s*(\d+)", texto)
    totais = {"total": int(t[1]), "online": int(o[1])} if t and o else None
    return out, totais


_LINHA_OPTICO = re.compile(
    r"^(\d+)/(\d+)/(\d+)\s+(-?[\d.]+)\s+([\d.]+)\s+([\d.]+)\s+[\d.]+/(-?[\d.]+)\s+[\d.]+/(-?[\d.]+)\s*$")


def optico(saida: str) -> dict[tuple[int, int], dict]:
    """`show onu-optical-info [pon N]` → {(porta, onu): temp/tensão/bias/TX/RX da ONU}. Só ONUs online."""
    checar_erro(saida)
    out = {}
    for linha in _limpar(saida).splitlines():
        m = _LINHA_OPTICO.match(linha.strip())
        if m:
            out[(int(m[2]), int(m[3]))] = {"temp": float(m[4]), "tensao": float(m[5]), "bias": float(m[6]),
                                           "tx": float(m[7]), "rx": float(m[8])}
    return out


# ------------------------------------------------------------------ equipamento


def _kv(saida: str) -> dict[str, str]:
    out = {}
    for linha in _limpar(saida).splitlines():
        if ":" in linha:
            k, v = linha.split(":", 1)
            out[k.strip().lower()] = v.strip()
    return out


def versao(saida: str) -> dict:
    checar_erro(saida)
    kv = _kv(saida)
    return {"firmware": kv.get("software version"), "hardware": kv.get("hardware version"),
            "serial": kv.get("product serial no."), "produto": None}


def sistema(saida: str) -> dict:
    """`show system` → uptime ("3 day 23 hour 37 minute 49 second 61 tick") e nome do produto."""
    checar_erro(saida)
    kv = _kv(saida)
    run = kv.get("system run time", "")
    seg = 0
    for n, u in re.findall(r"(\d+)\s*(day|hour|minute|second)", run):
        seg += int(n) * {"day": 86400, "hour": 3600, "minute": 60, "second": 1}[u]
    return {"uptime_s": seg or None, "produto": kv.get("product name"), "nome": kv.get("system name")}


def cpu(saida: str) -> float | None:
    """`show cpu-utilization` → uso em % (100 − ociosidade)."""
    checar_erro(saida)
    m = re.search(r"CPU Idle\s*:\s*(\d+(?:\.\d+)?)\s*%", saida, re.I)
    return round(100 - float(m[1]), 1) if m else None


def memoria(saida: str) -> dict:
    checar_erro(saida)
    t = re.search(r"Total Memory\s*:\s*(\d+)\s*MB", saida, re.I)
    f = re.search(r"Free Memory\s*:\s*(\d+)\s*MB", saida, re.I)
    total, livre = (float(t[1]) if t else None), (float(f[1]) if f else None)
    uso = round((total - livre) / total * 100, 1) if total and livre is not None else None
    return {"total_mb": total, "livre_mb": livre, "uso": uso}


def relogio(saida: str) -> datetime | None:
    """`show clock` → "Sun 2026/11/29 13:04:20 Brasilia -03:00" (ou "CCT 08:00") com fuso."""
    checar_erro(saida)
    m = re.search(r"(\d{4}/\d\d/\d\d \d\d:\d\d:\d\d)\s+\S+\s+([+-]?)(\d{1,2}):(\d\d)", saida)
    if not m:
        return None
    off = timedelta(hours=int(m[3]), minutes=int(m[4]))
    fuso = timezone(-off if m[2] == "-" else off)
    return datetime.strptime(m[1], "%Y/%m/%d %H:%M:%S").replace(tzinfo=fuso)


def sfp_pon(saida: str) -> dict:
    """`show opm diagnosis` (modo interface pon) → SFP da PON."""
    checar_erro(saida)
    texto = _limpar(saida)

    def val(rotulo: str, unidade: str) -> float | None:
        m = re.search(rf"{rotulo}\s*:\s*(?:[\d.]+\s*mw\s*\(\s*)?(-?\d+(?:\.\s?\d+)?)\s*{unidade}", texto, re.I)
        return float(m[1].replace(" ", "")) if m else None

    return {"temp": val("Temperature", "C"), "tensao": val("Voltage", "V"), "bias": val("Bias", "mA"),
            "tx": val("TX Power", "dBm"), "rx": val("RX Power", "dBm"),
            "vendor": None, "produto": None, "serial": None}
