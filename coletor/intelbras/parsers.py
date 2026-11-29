"""Parsers da CLI Intelbras OLT 8820i (firmware 2.1xx) — testados com saídas
reais anonimizadas em tests/fixtures/intelbras_*.txt. Ver NOTAS_INTELBRAS.md.
"""

from __future__ import annotations

import re
from datetime import datetime

from ..cdata.parsers import ErroCli

_ERRO = re.compile(
    r"^\s*(%\s*Invalid.*|Invalid (?:command|value|port|ONU ID).*|No such entry.*|ONU is not provisioned.*|"
    r"\S+ not set in command.*|Command not found.*)$", re.I | re.M)
# Com a CPU alta a OLT segura o comando e avisa antes da saída.
_AGUARDANDO = re.compile(r"^.*waiting to execute command.*$", re.I | re.M)


def checar_erro(saida: str) -> None:
    m = _ERRO.search(saida)
    if m:
        raise ErroCli(m.group(1).strip())


def _limpar(saida: str) -> str:
    return _AGUARDANDO.sub("", saida.replace("\r", ""))


def _na(v: str | None) -> str | None:
    if v is None:
        return None
    v = v.strip()
    return None if v in ("", "-", "--", "NULL", "*** n/a ***") else v


def _num(v: str | None) -> float | None:
    v = _na(v)
    if v is None:
        return None
    m = re.search(r"-?\d+(?:\.\d+)?", v)
    return float(m.group(0)) if m else None


def duracao(v: str | None) -> int | None:
    """"ddd:hh:mm:ss" (uptime da ONU e da placa) → segundos."""
    m = re.fullmatch(r"(\d+):(\d+):(\d+):(\d+)", (v or "").strip())
    if not m:
        return None
    d, h, mi, s = map(int, m.groups())
    return ((d * 24 + h) * 60 + mi) * 60 + s


def causa_queda(gpon_status: str | None) -> str | None:
    """"GPON ONU Status" → padrão de analise.motivo_offline. LOFI/LOAMI sem LOSI ficam como vieram."""
    v = (_na(gpon_status) or "").upper()
    if not v:
        return None
    partes = set(v.split("+"))
    if "DGI" in partes:
        return "dying-gasp"
    if "LOSI" in partes:
        return "LOS"
    return v


# ------------------------------------------------------------------ ONUs

_LINHA_STATUS = re.compile(
    r"^(?P<id>\d+)\s+(?P<sn>[0-9A-Fa-f]{8}|\S+)\s+(?P<oper>Active|Inactive|Blocked)\s+"
    r"(?P<omci>OK|Idle|In Progress|Error|-)\s+(?P<rx_olt>-?\d+(?:\.\d+)?\s*dBm|-)\s+"
    r"(?P<rx>-?\d+(?:\.\d+)?\s*dBm|-)\s+(?P<dist>\d+(?:\.\d+)?|-)\s+(?P<gpon>.*?)\s*"
    r"(?P<uptime>\d+:\d+:\d+:\d+|-)\s+(?P<auto>yes|no)\s*$",
    re.I,
)


def _onu(m: re.Match) -> dict:
    oper = m["oper"].capitalize()
    dist = _num(m["dist"])
    return {
        "onu_id": int(m["id"]),
        "serial": m["sn"].upper(),
        "oper": oper,
        "run_state": "online" if oper == "Active" else ("bloqueada" if oper == "Blocked" else "offline"),
        "omci": _na(m["omci"]),
        "rx_olt": _num(m["rx_olt"]),
        "rx": _num(m["rx"]),
        "distancia_m": int(round(dist * 1000)) if dist is not None else None,
        "gpon_status": _na(m["gpon"]),
        "last_down_cause": causa_queda(m["gpon"]) if oper != "Active" else None,
        "online_seg": duracao(m["uptime"]),
        "auto": m["auto"].lower() == "yes",
    }


_DBM = r"-?\d+(?:\.\d+)?\s*dBm|-"
# `details`: RX/TX na ONU, RX/TX na OLT, ..., tensão, bias e temperatura da ONU.
_LINHA_DETALHE = re.compile(
    rf"^(?P<id>\d+)\s+(?P<sn>\S+)\s+(?P<oper>Active|Inactive|Blocked)\s+(?P<omci>OK|Idle|In Progress|Error|-)\s+"
    rf"(?P<rx>{_DBM})\s+(?P<tx>{_DBM})\s+(?P<rx_olt>{_DBM})\s+(?P<tx_olt>{_DBM})\s+(?P<dist>\d+(?:\.\d+)?|-)\s+"
    r"(?P<gpon>.*?)\s*(?P<uptime>\d+:\d+:\d+:\d+|-)\s+(?P<auto>yes|no)\s+(?P<tensao>[\d.]+|-)\s+(?P<bias>[\d.]+|-)\s+"
    r"(?P<temp>-?[\d.]+|-)(?:\s+.*)?$", re.I)


def onus_status(saida: str) -> tuple[list[dict], dict | None]:
    """`onu status gpon <p> [details]` (ou `... onu <id>`) → (ONUs, totais do rodapé)."""
    checar_erro(saida)
    texto = _limpar(saida)
    out = []
    for linha in texto.splitlines():
        d = _LINHA_DETALHE.match(linha.strip())
        if d:
            out.append(_onu(d) | {"tx": _num(d["tx"]), "tx_olt": _num(d["tx_olt"]), "tensao": _num(d["tensao"]),
                                  "bias": _num(d["bias"]), "temp": _num(d["temp"])})
            continue
        m = _LINHA_STATUS.match(linha.strip())
        if m:
            out.append(_onu(m) | {"tx": None, "tx_olt": None, "tensao": None, "bias": None, "temp": None})
    t = re.search(r"Configured ONUs:\s*(\d+),\s*Active ONUs\s*=\s*(\d+)", texto)
    totais = {"total": int(t[1]), "online": int(t[2])} if t else None
    return out, totais


def inventario(saida: str) -> dict[int, dict]:
    """`onu inventory gpon <p>` → {onu_id: vendor, modelo, versões}. Só ONUs ativas; modelo pode ter espaços."""
    checar_erro(saida)
    out = {}
    for linha in _limpar(saida).splitlines():
        t = linha.split()
        if len(t) < 8 or t[0] != "gpon" or t[2] != "onu" or not t[1].isdigit() or not t[3].isdigit():
            continue
        out[int(t[3])] = {
            "porta": int(t[1]),
            "serial": t[4].upper(),
            "vendor": t[5],
            "modelo": " ".join(t[6:-2]) or None,
            "versao_hw": _na(t[-2]),
            "versao_sw": _na(t[-1]),
        }
    return out


def descricoes(saida: str) -> dict[tuple[int, int], str]:
    """`onu description show` → {(porta, onu_id): descrição}."""
    checar_erro(saida)
    out = {}
    for linha in _limpar(saida).splitlines():
        m = re.match(r"^\s*gpon\s+(\d+)\s+onu\s+(\d+)\s+(\S.*?)\s*$", linha)
        if m:
            out[(int(m[1]), int(m[2]))] = m[3]
    return out


# ------------------------------------------------------------------ alarmes

_LINHA_ALARME = re.compile(
    r"^\s*(?P<num>\d+)\s+(?P<tipo>\S.*?)\s{2,}(?P<recurso>\S.*?)\s{2,}(?P<info>\S.*?)\s{2,}"
    r"(?P<sev>Critical|Major|Minor|Warning)\s+(?P<data>\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\s*$",
    re.I,
)


def _recurso(r: str) -> tuple[int | None, int | None]:
    m = re.match(r"gpon\s+(\d+)(?:\s+onu\s+(\d+))?$", r.strip(), re.I)
    if not m:
        return None, None
    return int(m[1]), int(m[2]) if m[2] else None


def alarmes(saida: str) -> dict:
    """`alarm show` → ativos e histórico (últimos 100, só os já normalizados, com a data de início)."""
    checar_erro(saida)
    texto = _limpar(saida)
    secao = None
    out: dict = {"ativos": [], "historico": []}
    for linha in texto.splitlines():
        if re.search(r"\*\s*Alarms\s*\*", linha):
            secao = "ativos"
            continue
        if re.search(r"\*\s*History\s*\*", linha):
            secao = "historico"
            continue
        m = _LINHA_ALARME.match(linha)
        if not m or not secao:
            continue
        porta, onu = _recurso(m["recurso"])
        out[secao].append({
            "num": int(m["num"]), "tipo": m["tipo"].strip(), "recurso": m["recurso"].strip(),
            "info": _na(m["info"]), "severidade_olt": m["sev"].upper(), "data_olt": m["data"],
            "porta": porta, "onu_id": onu,
        })
    a = re.search(r"Alarm Count\s*:\s*(\d+)", texto)
    h = re.search(r"History Count\s*:\s*(\d+)", texto)
    out["total_ativos"] = int(a[1]) if a else None
    out["total_historico"] = int(h[1]) if h else None
    return out


def mensagem_alarme(a: dict) -> str:
    """Texto do alarme para o catálogo (coletor/alarmes.py): tipo + recurso
    (quando não é PON/ONU) + info. Ex.: "Dying Gasp DGi", "FAN fan 1 no detected"."""
    partes = [a["tipo"]]
    if a["porta"] is None or a["tipo"].lower() == "linkdown":
        partes.append(a["recurso"])
    if a["info"]:
        partes.append(a["info"])
    return " ".join(partes)


# ------------------------------------------------------------------ equipamento


def card_stats(saida: str) -> dict:
    """`card stats` → CPU, memória, uptime e versão da placa."""
    checar_erro(saida)
    for linha in _limpar(saida).splitlines():
        m = re.match(r"^\s*(\d+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+(\d+)\s+(\d+)\s+(\d+)\s*-\s*(\S+)\s+"
                     r"(\d+:\d+:\d+:\d+)\s+(\S+)\s*$", linha)
        if m:
            return {"cpu": float(m[3]), "mem_uso": float(m[4]), "mem_total_mb": round(int(m[5]) / 1024, 1),
                    "mem_livre_mb": round(int(m[6]) / 1024, 1), "mem_status": f"{m[7]} - {m[8]}",
                    "uptime_s": duracao(m[9]), "versao": m[10]}
    return {"cpu": None, "mem_uso": None, "mem_total_mb": None, "mem_livre_mb": None, "mem_status": None,
            "uptime_s": None, "versao": None}


def shelf(saida: str) -> dict:
    """`shelfctrl monitor` → sensores de temperatura e ventoinhas."""
    checar_erro(saida)
    texto = _limpar(saida)
    sensores = [{"nome": f"Sensor {m[1]}", "temp": float(m[2]) if m[2] else None}
                for m in re.finditer(r"^\s*Sensor\s+(\d+)\s+(?:([\d.]+)\s*C|\S+)\s*$", texto, re.M)]
    leitura = re.search(r"^\s*Temperature reading\s+(\S.*?)\s*$", texto, re.M)
    fans = []
    for m in re.finditer(r"^\s*Fan\s+(\d+)\s+(\S.*?)\s*$", texto, re.M):
        st = m[2]
        fans.append({"id": int(m[1]), "status": "Normal" if st.lower() == "detected" else st, "rpm": None})
    return {"sensores": sensores, "leitura": leitura[1] if leitura else None, "ventoinhas": fans}


def portas_pon(saida: str) -> dict[int, dict]:
    """`olt show port` → SFP de cada PON."""
    checar_erro(saida)
    out = {}
    for linha in _limpar(saida).splitlines():
        m = re.match(r"^\s*(\d)\s+(\S.*)$", linha)
        if not m:
            continue
        resto = m[2]
        presente = "not present" not in resto.lower()

        def val(unidade: str) -> float | None:
            x = re.search(rf"(-?\d+(?:\.\d+)?)\s*{unidade}\b", resto)
            return float(x[1]) if x else None

        # Tx Power e Rx Power são as duas colunas em dBm, nessa ordem.
        dbm = [float(x) for x in re.findall(r"(-?\d+(?:\.\d+)?)\s*dBm", resto)]
        out[int(m[1])] = {
            "temp": val("C"), "tensao": val("V"), "bias": val("mA"),
            "tx": dbm[0] if len(dbm) == 2 else None, "rx": dbm[1] if len(dbm) == 2 else None,
            "vendor": None, "produto": None, "serial": None,
            "estado": "ausente" if not presente else resto.split()[-1],
        }
    return out


def sfp(saida: str) -> dict:
    """`sfp show gpon <p>` → fabricante, part number e serial do SFP."""
    checar_erro(saida)
    texto = _limpar(saida)

    def campo(nome: str) -> str | None:
        m = re.search(rf"^\s*{nome}\s+(\S.*?)\s*$", texto, re.M)
        return _na(m[1]) if m else None

    return {"vendor": campo("Vendor"), "produto": campo("Part Number"), "serial": campo("Serial Number")}


def firmware(saida: str) -> dict:
    checar_erro(saida)
    texto = _limpar(saida)
    ativa = re.search(r"Firmware version:\s*(\S+)", texto)
    imagem = re.search(r"Activated image:\s*(\d+)", texto)
    outra = re.search(r"Unactivated version:\s*(\S+)", texto)
    return {"ativa": ativa[1] if ativa else None, "imagem": int(imagem[1]) if imagem else None,
            "outra": outra[1] if outra else None}


def data_olt(v: str) -> datetime | None:
    try:
        return datetime.strptime(v, "%Y-%m-%d %H:%M:%S")
    except ValueError:
        return None
