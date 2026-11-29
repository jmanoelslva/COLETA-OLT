"""Parsers da Huawei MA5600T/MA5800 — NÃO validados: formato documentado, fixtures fictícias."""

from __future__ import annotations

import re
from datetime import datetime

from ..cdata.parsers import ErroCli

_ERRO = re.compile(r"^\s*(%\s*(?:Unknown command|Parameter error|Too many parameters|Incomplete).*|Failure:.*)$",
                   re.I | re.M)


def checar_erro(saida: str) -> None:
    m = _ERRO.search(saida)
    if m:
        raise ErroCli(m.group(1).strip())


def _linhas(saida: str) -> list[str]:
    checar_erro(saida)
    return [x.rstrip() for x in saida.replace("\r", "").splitlines()]


def _num(v: str | None) -> float | None:
    m = re.fullmatch(r"-?\d+(?:\.\d+)?", (v or "").strip())
    return float(m[0]) if m else None


def _data(v: str | None) -> datetime | None:
    """"2026-11-20 10:00:01" ou com fuso ("...+08:00"): hora local da OLT, sem o fuso."""
    m = re.match(r"(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)", (v or "").strip())
    return datetime.strptime(m[1], "%Y-%m-%d %H:%M:%S") if m else None


def sn(hexa: str) -> str:
    """"48575443A1B2C3D4" → "HWTCA1B2C3D4" (vendor em ASCII, como no Controllr)."""
    h = hexa.strip().upper()
    if re.fullmatch(r"[0-9A-F]{16}", h):
        vendor = bytes.fromhex(h[:8]).decode("ascii", "replace")
        if vendor.isalnum():
            return vendor.upper() + h[8:]
    return h


# ------------------------------------------------------------------ ONUs


def resumo(saida: str) -> tuple[list[dict], dict | None]:
    """`display ont info summary F/S/P` → (ONTs da porta, totais). Duas tabelas:
    estado + última subida/queda/causa; serial, modelo, distância, RX/TX e descrição."""
    estado: dict[int, dict] = {}
    detalhe: dict[int, dict] = {}
    for x in _linhas(saida):
        m = re.match(r"^\s*(\d+)\s+(online|offline)\s+(\S+ \S+|-)\s+(\S+ \S+|-)\s*(\S.*?)?\s*$", x, re.I)
        if m:
            estado[int(m[1])] = {"run_state": m[2].lower(), "subiu": _data(m[3]), "caiu": _data(m[4]),
                                 "causa": (m[5] or "").strip() or None}
            continue
        m = re.match(r"^\s*(\d+)\s+([0-9A-Fa-f]{16})\s+(\S+)\s+(\d+|-)\s+(-?[\d.]+|-)/(-?[\d.]+|-)\s*(.*?)\s*$", x)
        if m:
            detalhe[int(m[1])] = {"sn": sn(m[2]), "modelo": m[3], "distancia_m": int(m[4]) if m[4] != "-" else None,
                                  "rx": _num(m[5]), "tx": _num(m[6]), "descricao": m[7] or None}
    out = [{"onu_id": i, **e, **detalhe.get(i, {})} for i, e in sorted(estado.items())]
    t = re.search(r"total of ONTs are:\s*(\d+),\s*online:\s*(\d+)", saida)
    return out, ({"total": int(t[1]), "online": int(t[2])} if t else None)


def optico(saida: str) -> dict[int, dict]:
    """`display ont optical-info P all` (modo interface gpon) → RX/TX na ONU, RX na OLT, temp, tensão, bias."""
    out = {}
    for x in _linhas(saida):
        m = re.match(r"^\s*(\d+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?\d+)\s+([\d.]+)\s+([\d.]+)\s*$", x)
        if m:
            out[int(m[1])] = {"rx": float(m[2]), "tx": float(m[3]), "rx_olt": float(m[4]), "temp": float(m[5]),
                              "tensao": float(m[6]), "bias": float(m[7])}
    return out


# ------------------------------------------------------------------ equipamento


def versao(saida: str) -> dict:
    """`display version` → produto, versão e uptime."""
    checar_erro(saida)
    v = re.search(r"VERSION\s*:\s*(\S+)", saida)
    prod = re.search(r"PRODUCT\s*:?\s*(\S+)", saida)
    up = re.search(r"Uptime is (\d+) day\(s\),\s*(\d+) hour\(s\),\s*(\d+) minute\(s\),\s*(\d+) second", saida)
    return {"firmware": v[1] if v else None, "modelo": prod[1] if prod else None,
            "uptime_s": (((int(up[1]) * 24 + int(up[2])) * 60 + int(up[3])) * 60 + int(up[4])) if up else None}


def cpu(saida: str) -> float | None:
    """`display cpu F/S` → "CPU occupancy: 12%"."""
    checar_erro(saida)
    m = re.search(r"CPU occupancy\s*:\s*(\d+(?:\.\d+)?)\s*%", saida, re.I)
    return float(m[1]) if m else None
