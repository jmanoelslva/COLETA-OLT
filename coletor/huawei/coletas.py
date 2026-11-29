"""Coletas da Huawei MA5600T/MA5800 — NÃO validado em OLT real (ver NOTAS_HUAWEI.md).
`frame_slot` = placa ("0/1"), portas a partir de 0. Quedas gravadas como na VSOL."""

from __future__ import annotations

import json
from datetime import timedelta

from ..cdata.sessao import VIEW_CONFIG, VIEW_GPON
from ..coletas import EstadoOlt
from ..config import OltConfig
from ..db import Banco, agora_utc, iso, remover_ausentes
from ..vsol.coletas import _gravar, _utc
from . import parsers as p
from .sessao import SessaoHuawei


def _porta(s: SessaoHuawei, olt: OltConfig, porta: int, estado: EstadoOlt) -> tuple[list, dict, dict, dict | None]:
    """→ (lista no formato da VSOL, horários, complementos, totais)."""
    onts, totais = p.resumo(s.executar(f"display ont info summary {olt.frame_slot}/{porta}", VIEW_CONFIG))
    agora = agora_utc()
    lista, hor, extra = [], {}, {}
    for o in onts:
        lista.append({"onu_id": o["onu_id"], "sn": o.get("sn"), "run_state": o["run_state"], "fase": o["run_state"]})
        subiu = _utc(o["subiu"], estado)
        hor[o["onu_id"]] = {"registro": o["subiu"], "queda": o["caiu"], "motivo": o["causa"],
                            "online_seg": int((agora - subiu).total_seconds()) if subiu and o["run_state"] == "online"
                            else None}
        extra[o["onu_id"]] = {k: o.get(k) for k in ("modelo", "distancia_m", "descricao")}
    return lista, hor, extra, totais


def coletar_alarmes(s: SessaoHuawei, olt: OltConfig, banco: Banco, estado: EstadoOlt) -> dict:
    ativos = eventos = 0
    for porta in olt.portas_pon:
        lista, hor, extra, _ = _porta(s, olt, porta, estado)
        with banco.conexao() as c:
            eventos += _gravar(c, olt, porta, lista, hor, estado, agora_utc(), extra)
        ativos += sum(o["run_state"] != "online" for o in lista)
    return {"ativos": ativos, "eventos_novos": eventos}


def coletar_onus(s: SessaoHuawei, olt: OltConfig, banco: Banco, estado: EstadoOlt,
                 portas: list[int] | None = None) -> dict:
    total = eventos = removidas = sinais = 0
    for porta in portas or olt.portas_pon:
        lista, hor, extra, totais = _porta(s, olt, porta, estado)
        sg = p.optico(s.executar(f"display ont optical-info {porta} all", VIEW_GPON)) if lista else {}
        agora = agora_utc()
        agora_s = iso(agora)
        with banco.conexao() as c:
            eventos += _gravar(c, olt, porta, lista, hor, estado, agora, extra)
            c.executemany(
                "INSERT INTO sinais_onu (olt_id, porta, onu_id, coletado_em, rx, tx, tensao, bias, temp) "
                "VALUES (?,?,?,?,?,?,?,?,?)",
                [(olt.id, porta, i, agora_s, x["rx"], x["tx"], x["tensao"], x["bias"], x["temp"]) for i, x in sg.items()])
            c.executemany("INSERT INTO sinais_olt (olt_id, porta, onu_id, coletado_em, rx_olt) VALUES (?,?,?,?,?)",
                          [(olt.id, porta, i, agora_s, x["rx_olt"]) for i, x in sg.items()])
            if totais:
                c.execute("INSERT INTO pon_resumo (olt_id, porta, coletado_em, total, online) VALUES (?,?,?,?,?)",
                          (olt.id, porta, agora_s, totais["total"], totais["online"]))
                if totais["total"] == len(lista):
                    removidas += len(remover_ausentes(c, olt.id, porta, {o["onu_id"] for o in lista}))
        total += len(lista)
        sinais += len(sg)
    return {"onus": total, "sinais": sinais, "eventos_novos": eventos, "removidas": removidas}


def coletar_sistema(s: SessaoHuawei, olt: OltConfig, banco: Banco, estado: EstadoOlt) -> dict:
    ver = p.versao(s.executar("display version", VIEW_CONFIG))
    agora = agora_utc()
    boot = agora - timedelta(seconds=ver["uptime_s"]) if ver["uptime_s"] else None
    estado.boot_utc = boot
    estado.hostname = s.hostname
    with banco.conexao() as c:
        c.execute(
            """INSERT INTO olt_status (olt_id, coletado_em, uptime_s, boot_em, ventoinhas, fontes, firmware, versao)
               VALUES (?,?,?,?,'[]','[]',?,?)""",
            (olt.id, iso(agora), ver["uptime_s"], iso(boot), json.dumps(ver),
             json.dumps({"hardware": ver["modelo"] or olt.modelo, "firmware": ver["firmware"], "web": None})),
        )
        c.execute("UPDATE olts SET hostname = ? WHERE id = ?", (estado.hostname, olt.id))
    return {"firmware": ver["firmware"]}


def consultar_onu(s: SessaoHuawei, olt: OltConfig, banco: Banco, estado: EstadoOlt, porta: int, onu_id: int) -> dict:
    lista, hor, extra, _ = _porta(s, olt, porta, estado)
    lista = [o for o in lista if o["onu_id"] == onu_id]
    sg = p.optico(s.executar(f"display ont optical-info {porta} all", VIEW_GPON)).get(onu_id)
    agora_s = iso(agora_utc())
    with banco.conexao() as c:
        _gravar(c, olt, porta, lista, hor, estado, agora_utc(), extra, lista_completa=False)
        if sg:
            c.execute("INSERT INTO sinais_onu (olt_id, porta, onu_id, coletado_em, rx, tx, tensao, bias, temp) "
                      "VALUES (?,?,?,?,?,?,?,?,?)",
                      (olt.id, porta, onu_id, agora_s, sg["rx"], sg["tx"], sg["tensao"], sg["bias"], sg["temp"]))
            c.execute("INSERT INTO sinais_olt (olt_id, porta, onu_id, coletado_em, rx_olt) VALUES (?,?,?,?,?)",
                      (olt.id, porta, onu_id, agora_s, sg["rx_olt"]))
    return {"status": lista[0] if lista else None, "sinal": sg}
