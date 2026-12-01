"""Parsers da VSOL V1600G (V1.4.5R/V1.4.7R). A sessão já troca "ESC[nC" por espaços."""

from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone

from ..cdata.parsers import ErroCli

_ERRO = re.compile(r"^\s*(%\s*(?:Unknown command|Command incomplete|Invalid|Ambiguous|Error).*)$", re.I | re.M)


def checar_erro(saida: str) -> None:
    m = _ERRO.search(saida)
    if m:
        raise ErroCli(m.group(1).strip())


def _linhas(saida: str) -> list[str]:
    checar_erro(saida)
    return [x.strip() for x in saida.replace("\r", "").splitlines() if x.strip()]


def _na(v: str | None) -> str | None:
    v = (v or "").strip()
    return None if v in ("", "N/A", "-") else v


def _data(v: str | None) -> datetime | None:
    """"2026:11:29 10:12:47" (time-stamp) → datetime local da OLT."""
    v = _na(v)
    try:
        return datetime.strptime(v, "%Y:%m:%d %H:%M:%S") if v else None
    except ValueError:
        return None


def duracao(v: str | None) -> int | None:
    """"7 09:03:06" ou "03:42:53" (alive time) → segundos."""
    m = re.fullmatch(r"(?:(\d+)\s+)?(\d+):(\d+):(\d+)", (v or "").strip())
    if not m:
        return None
    d, h, mi, s = (int(x or 0) for x in m.groups())
    return ((d * 24 + h) * 60 + mi) * 60 + s


def causa_queda(motivo: str | None) -> str | None:
    """"Power Off" / "Onu Los" → padrão dos outros fabricantes (analise.motivo_offline)."""
    m = (_na(motivo) or "").lower()
    if not m:
        return None
    if "power" in m or "dying" in m:
        return "dying-gasp"
    if "los" in m:
        return "LOS"
    return motivo.strip()


# ------------------------------------------------------------------ ONUs (modo PON)


def estado(saida: str) -> list[dict]:
    """`show onu state` → ONUs da PON: admin, OMCC, fase e serial."""
    out = []
    for x in _linhas(saida):
        m = re.match(r"^GPON\d+/(\d+):(\d+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)$", x)
        if m:
            out.append({"porta": int(m[1]), "onu_id": int(m[2]), "admin": m[3], "omcc": m[4], "fase": m[5],
                        "sn": m[6].upper(), "run_state": "online" if m[5].lower() == "working" else "offline"})
    return out


def info(saida: str) -> dict[int, dict]:
    """`show onu info` → {onu_id: modelo, perfil}."""
    out = {}
    for x in _linhas(saida):
        m = re.match(r"^GPON\d+/\d+:(\d+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)$", x)
        if m:
            out[int(m[1])] = {"modelo": _na(m[2]), "perfil": _na(m[3])}
    return out


_DATA = r"(N/A|\d{4}:\d+:\d+ \d+:\d+:\d+)"


def horarios(saida: str) -> dict[int, dict]:
    """`show onu [id] time-stamp` → {onu_id: último registro, última queda, motivo, tempo no ar}."""
    out = {}
    for x in _linhas(saida):
        m = re.match(rf"^\d+/(\d+)\s+{_DATA}\s+{_DATA}\s+(.+?)\s+((?:\d+\s+)?\d+:\d+:\d+|N/A)$", x)
        if m:
            out[int(m[1])] = {"registro": _data(m[2]), "queda": _data(m[3]), "motivo": _na(m[4]),
                              "online_seg": duracao(m[5])}
    return out


def sinais(saida: str) -> dict[int, dict]:
    """`show pon onu [id|all] rx-power` → {onu_id: RX na ONU, RX na OLT}.
    PON cujo SFP não mede o RX por ONU traz "N/A -1" na coluna da OLT."""
    out = {}
    for x in _linhas(saida):
        m = re.match(r"^(\d+)\s+(-?\d+(?:\.\d+)?|N/A)\s+(-?\d+(?:\.\d+)?|N/A)(?:\s+-?\d+)?$", x)
        if m:
            out[int(m[1])] = {"rx": float(m[2]) if m[2] != "N/A" else None,
                              "rx_olt": float(m[3]) if m[3] != "N/A" else None}
    return out


def distancias(saida: str) -> dict[int, int]:
    """`show onu 1-128 distance` → {onu_id: metros}."""
    return {int(m[1]): int(m[2]) for x in _linhas(saida)
            if (m := re.match(r"^onu (\d+) Distance:\s*(\d+)\s*m$", x, re.I))}


def descricoes(saida: str) -> dict[int, str]:
    """`show onu 1-128 desc` → {onu_id: descrição}. A padrão ("GPON0/1:5") não conta."""
    out = {}
    for x in _linhas(saida):
        m = re.match(r"^onu (\d+) Description:\s*(.*)$", x, re.I)
        if m and m[2].strip() and not re.fullmatch(r"GPON\d+/\d+:\d+", m[2].strip()):
            out[int(m[1])] = m[2].strip()
    return out


# ------------------------------------------------------------------ equipamento


def _campo(saida: str, rotulo: str) -> str | None:
    m = re.search(rf"^\s*{rotulo}\s*:\s*(.*?)\s*$", saida.replace("\r", ""), re.M | re.I)
    return m[1] if m else None


def portas_eth(saida: str) -> list[dict]:
    """`show onu <id> eth` (em interface gpon 0/N) → portas LAN. Speed status "full-1000" ou "unknown";
    Link status up/down; Admin status disable = desativada."""
    checar_erro(saida)
    out = []
    for bloco in re.split(r"^\s*(?=Interface\s*:)", saida.replace("\r", ""), flags=re.M)[1:]:
        n = re.search(r"Interface\s*:\s*\S*?(\d+)\s*$", bloco, re.M)
        if not n:
            continue
        vel = re.match(r"(full|half)-(\d+)", _campo(bloco, "Speed status") or "", re.I)
        up = (_campo(bloco, "Link status") or "").lower() == "up"
        desativada = (_campo(bloco, "Admin status") or "").lower() == "disable"
        out.append({"porta": int(n[1]), "tipo": None,
                    "velocidade_mbps": int(vel[2]) if vel and up else None,
                    "duplex": vel[1].lower() if vel and up else None,
                    "link": "disabled" if desativada else "up" if up else "down"})
    return out


def sfp_pon(saida: str) -> dict:
    """`show pon optical transceiver` (modo PON) → SFP da PON (sem RX)."""
    checar_erro(saida)

    def num(rotulo: str) -> float | None:
        v = _campo(saida, rotulo)
        m = re.match(r"-?\d+(?:\.\d+)?", v or "")
        return float(m[0]) if m else None

    return {"temp": num("Temperature"), "tensao": num("Voltage"), "bias": num("TxBias"), "tx": num("TxPower"),
            "rx": None, "vendor": None, "produto": None, "serial": None}


def versao(saida: str) -> dict:
    checar_erro(saida)
    return {"modelo": _campo(saida, "Olt Device Model"), "hardware": _campo(saida, "Hardware Version"),
            "firmware": (_campo(saida, "Software Version") or "").split(" /")[0] or None,
            "serial": _campo(saida, "Olt Serial Number")}


def cpu(saida: str) -> float | None:
    checar_erro(saida)
    m = re.search(r"Current CPU Usage:\s*(\d+(?:\.\d+)?)\s*%", saida)
    return float(m[1]) if m else None


def memoria(saida: str) -> dict:
    checar_erro(saida)
    uso = re.search(r"Current Memory Usage:\s*(\d+(?:\.\d+)?)\s*%", saida)
    total = re.search(r"MemTotal:\s*(\d+)\s*kB", saida)
    livre = re.search(r"MemAvailable:\s*(\d+)\s*kB", saida)
    return {"uso": float(uso[1]) if uso else None,
            "total_mb": round(int(total[1]) / 1024, 1) if total else None,
            "livre_mb": round(int(livre[1]) / 1024, 1) if livre else None}


def uptime(saida: str) -> int | None:
    """`show sys running-time` → "7 Days 9 Hours 5 Minutes 42 Seconds" em segundos."""
    checar_erro(saida)
    seg = sum(int(n) * {"day": 86400, "hour": 3600, "minute": 60, "second": 1}[u.lower().rstrip("s")]
              for n, u in re.findall(r"(\d+)\s*(Days?|Hours?|Minutes?|Seconds?)", saida, re.I))
    return seg or None


def ventilacao(saida: str) -> dict:
    """`show fan` → estado das ventoinhas e temperatura do chassi."""
    checar_erro(saida)
    est = _campo(saida, "current fans state")
    t = re.search(r"current temperature:\s*(-?\d+(?:\.\d+)?)", saida, re.I)
    return {"ventoinhas": [{"id": 1, "status": "Normal" if est and "running" in est.lower() else (est or "?"),
                            "rpm": None}] if est else [],
            "temp": float(t[1]) if t else None}


def fontes(saida: str) -> list[dict]:
    """`show sys power` → "power1 status: on"."""
    checar_erro(saida)
    return [{"slot": int(m[1]), "status": "working" if m[2].lower() == "on" else "notworking"}
            for m in re.finditer(r"power(\d+)\s+status:\s*(\S+)", saida, re.I)]


def relogio(saida_time: str, saida_fuso: str) -> datetime | None:
    """`show time` ("Sun Nov 29 13:56:06 2026") + `show sys timezone` ("Time Zone : -3")."""
    checar_erro(saida_time)
    m = re.search(r"date/time is\s*:\s*\w+\s+(\w+\s+\d+\s+\d+:\d+:\d+\s+\d{4})", saida_time)
    f = re.search(r"Time Zone\s*:\s*([+-]?\d+(?:\.\d+)?)", saida_fuso)
    if not m:
        return None
    fuso = timezone(timedelta(hours=float(f[1]))) if f else timezone(timedelta(hours=-3))
    return datetime.strptime(" ".join(m[1].split()), "%b %d %H:%M:%S %Y").replace(tzinfo=fuso)
