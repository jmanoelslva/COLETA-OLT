"""Parsers da ZTE C610 (V1.2.2). Interfaces `gpon_olt-S/L/P` e `gpon_onu-S/L/P:ONU`."""

from __future__ import annotations

import re
from datetime import datetime

from ..cdata.parsers import ErroCli

# "No related information to show" = lista vazia (porta sem ONU), não erro.
_ERRO = re.compile(r"^\s*(%Error \d+:(?!\s*No related information).*)$", re.M)


def checar_erro(saida: str) -> None:
    m = _ERRO.search(saida)
    if m:
        raise ErroCli(m.group(1).strip())


def _linhas(saida: str) -> list[str]:
    checar_erro(saida)
    return [x.strip() for x in saida.replace("\r", "").splitlines() if x.strip()]


def _campo(saida: str, rotulo: str) -> str | None:
    m = re.search(rf"{rotulo}\s*:\s*(.*?)(?:\s{{2,}}\S[^:]*:|\s*$)", saida, re.M)
    return m[1].strip() if m and m[1].strip() else None


def _num(v: str | None) -> float | None:
    m = re.search(r"-?\d+(?:\.\d+)?", v or "")
    return float(m[0]) if m else None


def causa_queda(fase: str | None) -> str | None:
    """Phase state / Cause → padrão dos outros fabricantes (analise.motivo_offline)."""
    f = (fase or "").strip().lower()
    if not f or f == "working":
        return None
    if f == "dyinggasp":
        return "dying-gasp"
    if f.startswith("los"):
        return "LOS"
    return fase.strip()


# ------------------------------------------------------------------ ONUs (por porta)


def estado(saida: str) -> list[dict]:
    """`show gpon onu state gpon_olt-S/L/P` → fase (`working`, `DyingGasp`, `LOS`, `OffLine`...)."""
    out = []
    for x in _linhas(saida):
        m = re.match(r"^\d+/\d+/(\d+):(\d+)\s+(\S+)\s+(\S+)\s+(\S+)", x)
        if m:
            out.append({"porta": int(m[1]), "onu_id": int(m[2]), "admin": m[3], "omcc": m[4], "fase": m[5],
                        "run_state": "online" if m[5].lower() == "working" else "offline",
                        "last_down_cause": causa_queda(m[5])})
    return out


def base(saida: str) -> dict[int, dict]:
    """`show gpon onu baseinfo gpon_olt-S/L/P` → {onu: modelo, serial}."""
    out = {}
    for x in _linhas(saida):
        m = re.match(r"^gpon_onu-\d+/\d+/\d+:(\d+)\s+(\S+)\s+\S+\s+SN:(\S+)", x)
        if m:
            out[int(m[1])] = {"modelo": m[2], "sn": m[3].upper()}
    return out


def potencias(saida: str) -> dict[int, float | None]:
    """`show pon power onu-rx|olt-rx gpon_olt-S/L/P` → {onu: dBm}; offline = `N/A`/`no signal`."""
    out = {}
    for x in _linhas(saida):
        m = re.match(r"^gpon_onu-\d+/\d+/\d+:(\d+)\s+(.+)$", x)
        if m:
            v = re.match(r"(-?\d+(?:\.\d+)?)\(dbm\)", m[2].strip(), re.I)
            out[int(m[1])] = float(v[1]) if v else None
    return out


def atenuacao(saida: str) -> dict:
    """`show pon power attenuation gpon_onu-...` → RX/TX na OLT e na ONU de uma ONU."""
    checar_erro(saida)
    up = re.search(r"up\s+Rx\s*:\s*(-?[\d.]+)\(dbm\)\s+Tx\s*:\s*(-?[\d.]+)\(dbm\)", saida, re.I)
    down = re.search(r"down\s+Tx\s*:\s*(-?[\d.]+)\(dbm\)\s+Rx\s*:\s*(-?[\d.]+)\(dbm\)", saida, re.I)
    return {"rx_olt": float(up[1]) if up else None, "tx": float(up[2]) if up else None,
            "rx": float(down[2]) if down else None}


def _data(v: str) -> datetime | None:
    return None if v.startswith("0000") else datetime.strptime(v, "%Y-%m-%d %H:%M:%S")


def detalhe(saida: str) -> dict:
    """`show gpon onu detail-info gpon_onu-...` → nome, distância, tempo online e últimas
    entradas/saídas (até 10, com causa)."""
    checar_erro(saida)
    # "143h 55m 57s"; aceita dias ("3d 4h ...").
    dur = re.search(r"Online Duration:[ \t]*([\ddhms \t]+)", saida)
    _UN = {"d": 86400, "h": 3600, "m": 60, "s": 1}
    seg = sum(int(n) * _UN[u] for n, u in re.findall(r"(\d+)\s*([dhms])", dur[1])) if dur else None
    dist = re.search(r"ONU Distance:\s*(\d+)\s*m", saida)
    hist = []
    for m in re.finditer(r"^\s*\d+\s+(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\s+(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\s*(\S*)\s*$",
                         saida, re.M):
        entrou, saiu = _data(m[1]), _data(m[2])
        if entrou or saiu:
            hist.append({"entrou": entrou, "saiu": saiu, "causa": m[3] or None})
    ultima_saida = max((h for h in hist if h["saiu"]), key=lambda h: h["saiu"], default=None)
    nome = _campo(saida, "Name")
    desc = _campo(saida, "Description")
    sn = _campo(saida, "Serial number")
    # Nome padrão "ONU_<serial>" e descrição mascarada não identificam o cliente.
    rotulo = next((v for v in (desc, nome) if v and not set(v) <= {"*"} and v != f"ONU_{sn}"), None)
    return {
        "descricao": rotulo,
        "distancia_m": int(dist[1]) if dist else None,
        "online_seg": seg,
        "fase": _campo(saida, "Phase state"),
        "ultima_entrada": max((h["entrou"] for h in hist if h["entrou"]), default=None),
        "ultima_saida": ultima_saida["saiu"] if ultima_saida else None,
        "causa_saida": causa_queda(ultima_saida["causa"]) if ultima_saida else None,
        "ultimo_dying_gasp": max((h["saiu"] for h in hist if h["saiu"] and causa_queda(h["causa"]) == "dying-gasp"),
                                 default=None),
        "historico": hist,
    }


# ------------------------------------------------------------------ alarmes

_ALARME = re.compile(
    r"An alarm (?P<num>\d+)(?:-\((?P<codigo>\d+)\))? ID (?P<id>\d+) level (?P<nivel>\d+) occurred at "
    r"(?P<quando>\d\d:\d\d:\d\d \d\d-\d\d-\d{4})(?:, cleared at (?P<fim>\d\d:\d\d:\d\d \d\d-\d\d-\d{4}))?"
    r"[^\n]*\n\s*(?P<texto>%[^\n]*)")


def _quando(v: str | None) -> datetime | None:
    return datetime.strptime(v, "%H:%M:%S %m-%d-%Y") if v else None


def alarmes(saida: str) -> list[dict]:
    """`show alarm current` / `show alarm history start-time ...` (com `terminal width 512`)."""
    checar_erro(saida)
    out = []
    for m in _ALARME.finditer(saida.replace("\r", "")):
        texto = re.sub(r"^%\S+%\s*", "", m["texto"]).strip()
        onu = re.search(r"slot (\d+) port (\d+) onu (\d+)", texto)
        porta = onu or re.search(r"slot (\d+) port (\d+)", texto)
        out.append({
            "id": int(m["id"]), "codigo": int(m["codigo"] or m["num"]), "nivel": int(m["nivel"]),
            "inicio": _quando(m["quando"]), "fim": _quando(m["fim"]),
            "mensagem": re.sub(r"\s*\(rack [^)]*\)\s*$", "", re.sub(r"\s{2,}", " ", texto)),
            "slot": int(porta[1]) if porta else None, "porta": int(porta[2]) if porta else None,
            "onu_id": int(onu[3]) if onu else None,
        })
    return out


# ------------------------------------------------------------------ equipamento


def placas(saida: str) -> list[dict]:
    """`show card` → shelf, slot, tipo, portas, estado."""
    out = []
    for x in _linhas(saida):
        m = re.match(r"^(\d+)\s+(\d+)\s+(\S+)\s+(?:(\S+)\s+)?(\d+)\s+(?:\S+\s+)?(INSERVICE|OFFLINE|\S+)$", x)
        if m:
            out.append({"shelf": int(m[1]), "slot": int(m[2]), "tipo": m[3], "portas": int(m[5]), "status": m[6]})
    return out


def processador(saida: str) -> dict:
    """`show processor` → CPU (1 min) e memória da MPU."""
    checar_erro(saida)
    m = re.search(r"^MPU\S*\s+\S+\s+(\d+)%\s+(\d+)%\s+(\d+)%\s+(\d+)%\s+(\d+)\s+(\d+)\s+([\d.]+)%", saida, re.M)
    if not m:
        return {"cpu": None, "mem_total_mb": None, "mem_livre_mb": None, "mem_uso": None}
    return {"cpu": float(m[2]), "mem_total_mb": float(m[5]), "mem_livre_mb": float(m[6]),
            "mem_uso": round(float(m[7]), 1)}


def software(saida: str) -> dict:
    """`show software` → modelo, versão e uptime ("182 day(s), 16 hour(s), 4 minute(s)")."""
    checar_erro(saida)
    ver = re.search(r"Version:\s*([^,\n]+)", saida)
    modelo = re.search(r"^(ZXA10 \S+)", saida, re.M)
    up = re.search(r"uptime is\s*(\d+) day\S*,\s*(\d+) hour\S*,\s*(\d+) minute", saida)
    return {"modelo": modelo[1] if modelo else None, "firmware": ver[1].strip() if ver else None,
            "uptime_s": (int(up[1]) * 86400 + int(up[2]) * 3600 + int(up[3]) * 60) if up else None}


def temperatura(saida: str) -> dict:
    """`show temperature detail 1` → maior temperatura das placas e do ambiente."""
    checar_erro(saida)
    placas_ = [int(m[1]) for m in re.finditer(r"^\S+\s+\d+\s+\d+\s+.+?\s+\S+\s+\d+\s+\d+\s+\d+\s+\d+\s+(\d+)\s*$",
                                              saida, re.M)]
    amb = re.search(r"^ENV\s+\S+\s+\d+\s+(\d+)", saida, re.M)
    return {"placa": max(placas_) if placas_ else None, "ambiente": int(amb[1]) if amb else None}


def modulo_optico(saida: str) -> dict:
    """`show optical-module-info gpon_olt-...` → SFP da PON (sem RX)."""
    checar_erro(saida)
    return {"temp": _num(_campo(saida, "Temperature")), "tensao": _num(_campo(saida, "Supply-Vol")),
            "bias": _num(_campo(saida, "TxBias-Current")), "tx": _num(_campo(saida, "TxPower")), "rx": None,
            "vendor": _campo(saida, "Vendor-Name"), "produto": _campo(saida, "Product-Name"),
            "serial": _campo(saida, "Sequence-Number")}


def relogio(saida: str) -> datetime | None:
    """`show clock` → "14:22:16 America/Maceio Sun Nov 29 2026" (hora local, sem offset)."""
    checar_erro(saida)
    m = re.search(r"(\d\d:\d\d:\d\d)\s+\S+\s+\w+\s+(\w+ \d+ \d{4})", saida)
    return datetime.strptime(f"{m[2]} {m[1]}", "%b %d %Y %H:%M:%S") if m else None


def portas_eth(saida: str) -> list[dict]:
    """`show gpon remote-onu interface eth gpon_onu-...` → portas LAN. Speed status "full-1000",
    "half-100" ou "unknown" (sem cabo); Operate status enable/disable; Admin status lock = desativada."""
    checar_erro(saida)
    out = []
    for bloco in re.split(r"^\s*(?=Interface\s*:)", saida, flags=re.M)[1:]:
        n = re.search(r"Interface\s*:\s*\S*?(\d+)\s*$", bloco, re.M)
        if not n:
            continue
        vel = re.match(r"(full|half)-(\d+)", _campo(bloco, "Speed status") or "", re.I)
        operando = (_campo(bloco, "Operate status") or "").lower() == "enable"
        travada = (_campo(bloco, "Admin status") or "").lower() == "lock"
        out.append({"porta": int(n[1]), "tipo": None,
                    "velocidade_mbps": int(vel[2]) if vel and operando else None,
                    "duplex": vel[1].lower() if vel and operando else None,
                    "link": "disabled" if travada else "up" if operando else "down"})
    return out
