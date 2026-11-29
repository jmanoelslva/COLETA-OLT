"""Coletas da Intelbras 8820i. Mesmas tabelas da C-DATA e da Datacom.

Estratégia (ver NOTAS_INTELBRAS.md):
- `onu status gpon <p>` traz, por porta, status, RX na ONU **e** na OLT,
  distância, uptime e o motivo da ONU inativa: não há ciclo próprio de RX OLT.
- Serial completo = Vendor ID + Serial do `onu inventory` (só lista ONUs
  ativas). ONU inativa mantém o serial já conhecido.
- Alarmes: `alarm show` traz os ativos e um histórico dos que já
  normalizaram (últimos 100), com a data em que surgiram. O que some da lista
  de ativos entre duas leituras vira "normalizou" com a hora da leitura.
- A OLT mostra hora local sem fuso: assumimos UTC−3 (Brasil, sem horário de verão).
"""

from __future__ import annotations

import json
import logging
from datetime import timedelta, timezone

from .. import alarmes as cat
from ..cdata.parsers import ErroCli
from ..coletas import EstadoOlt, _gravar_sfp
from ..config import OltConfig
from ..db import Banco, agora_utc, iso, remover_ausentes
from . import parsers as p
from .sessao import SessaoIntelbras

log = logging.getLogger(__name__)

FUSO = timezone(timedelta(hours=-3))
# Fabricante/serial do SFP da PON quase nunca mudam: relê a cada 6 h.
SFP_INFO_S = 6 * 3600


def _chave(a: dict) -> str:
    return f"{a['data_olt']}|{a['porta'] if a['porta'] is not None else ''}|" \
           f"{a['onu_id'] if a['onu_id'] is not None else ''}|{a['num']}|{a['tipo']}"


def _classificar(a: dict) -> tuple[str, cat.Classificacao, str]:
    mensagem = p.mensagem_alarme(a)
    cl = cat.classificar(mensagem)
    sev = cat.SEVERIDADE_DATACOM.get(a["severidade_olt"], "menor") if cl.codigo == "outro" else cl.severidade
    return mensagem, cl, sev


def _evento(c, olt_id: str, chave: str, data_olt: str, data_utc, estimada: bool, porta, onu, mensagem: str,
            codigo: str, sev: str, acao: str) -> int:
    return c.execute(
        """INSERT OR IGNORE INTO alarmes_eventos
           (olt_id, chave, data_olt, data_utc, data_estimada, porta, onu_id, uni, mensagem, codigo, acao,
            severidade, visto_em)
           VALUES (?,?,?,?,?,?,?,NULL,?,?,?,?,?)""",
        (olt_id, chave, data_olt, iso(data_utc), int(estimada), porta, onu, mensagem, codigo, acao,
         "info" if acao == "normalizou" else sev, iso(agora_utc())),
    ).rowcount


def _utc(data_olt: str):
    d = p.data_olt(data_olt)
    return d.replace(tzinfo=FUSO).astimezone(timezone.utc) if d else None


# ------------------------------------------------------------------ alarmes


def coletar_alarmes(s: SessaoIntelbras, olt: OltConfig, banco: Banco, estado: EstadoOlt) -> dict:
    r = p.alarmes(s.executar("alarm show"))
    agora = agora_utc()
    agora_s = iso(agora)
    novos = normalizados = 0
    with banco.conexao() as c:
        anteriores = {x["chave"]: dict(x) for x in c.execute(
            "SELECT * FROM alarmes_ativos WHERE olt_id = ?", (olt.id,))}
        # Histórico: alarmes que já normalizaram. Registra o surgimento (inclusive
        # os que nasceram e sumiram entre duas leituras).
        for a in r["historico"]:
            mensagem, cl, sev = _classificar(a)
            novos += _evento(c, olt.id, _chave(a), a["data_olt"], _utc(a["data_olt"]), False, a["porta"],
                             a["onu_id"], mensagem, cl.codigo, sev, "alarme")
        atuais = {}
        c.execute("DELETE FROM alarmes_ativos WHERE olt_id = ?", (olt.id,))
        for a in r["ativos"]:
            chave = _chave(a)
            mensagem, cl, sev = _classificar(a)
            atuais[chave] = a
            c.execute(
                """INSERT OR REPLACE INTO alarmes_ativos (olt_id, chave, data_olt, data_utc, data_estimada, porta,
                       onu_id, uni, mensagem, codigo, severidade, primeiro_visto, ultimo_visto)
                   VALUES (?,?,?,?,0,?,?,NULL,?,?,?,?,?)""",
                (olt.id, chave, a["data_olt"], iso(_utc(a["data_olt"])), a["porta"], a["onu_id"], mensagem,
                 cl.codigo, sev, anteriores.get(chave, {}).get("primeiro_visto", agora_s), agora_s),
            )
            novos += _evento(c, olt.id, chave, a["data_olt"], _utc(a["data_olt"]), False, a["porta"], a["onu_id"],
                             mensagem, cl.codigo, sev, "alarme")
        for chave, x in anteriores.items():
            if chave not in atuais:
                normalizados += _evento(
                    c, olt.id, chave + "|normalizou", _local(agora), agora, True, x["porta"], x["onu_id"],
                    f"{x['mensagem']} (normalizou)", x["codigo"], "info", "normalizou")
    return {"ativos": len(r["ativos"]), "historico_lido": len(r["historico"]), "eventos_novos": novos,
            "normalizados": normalizados}


def _local(dt) -> str:
    return dt.astimezone(FUSO).strftime("%Y-%m-%d %H:%M:%S")


# ------------------------------------------------------------------ equipamento


def coletar_sistema(s: SessaoIntelbras, olt: OltConfig, banco: Banco, estado: EstadoOlt) -> dict:
    card = p.card_stats(s.executar("card stats"))
    shelf = p.shelf(s.executar("shelfctrl monitor"))
    fw = p.firmware(s.executar("firmware show"))
    sfps = p.portas_pon(s.executar("olt show port"))
    # Fabricante/modelo/serial do SFP: um comando por porta, relido a cada 6 h.
    info_sfp: dict = estado.extras.setdefault("sfp_info", {})
    vencido = agora_utc() - timedelta(seconds=SFP_INFO_S)
    for porta, sfp in sfps.items():
        if porta not in olt.portas_pon or sfp["estado"] == "ausente":
            continue
        guardado = info_sfp.get(porta)
        if not guardado or guardado["lido_em"] < vencido:
            try:
                info_sfp[porta] = {**p.sfp(s.executar(f"sfp show gpon {porta}")), "lido_em": agora_utc()}
            except ErroCli as e:
                log.warning("[%s] sfp show gpon %s: %s", olt.id, porta, e)
                continue
        sfp.update({k: info_sfp[porta][k] for k in ("vendor", "produto", "serial")})
    estado.hostname = s.hostname

    agora = agora_utc()
    boot = agora - timedelta(seconds=card["uptime_s"]) if card["uptime_s"] else None
    estado.boot_utc = boot
    temps = [x["temp"] for x in shelf["sensores"] if x["temp"] is not None]
    versao = {"hardware": olt.modelo or "Intelbras 8820i", "firmware": fw["ativa"] or card["versao"], "web": None}
    agora_s = iso(agora)
    with banco.conexao() as c:
        c.execute(
            """INSERT INTO olt_status
               (olt_id, coletado_em, cpu, load1, load5, load15, mem_total_mb, mem_livre_mb, mem_uso, temp_placa,
                uptime_s, boot_em, relogio_olt, desvio_relogio_s, ventoinhas, fontes, firmware, versao, sensores,
                plataforma)
               VALUES (?,?,?,NULL,NULL,NULL,?,?,?,?,?,?,NULL,NULL,?,?,?,?,?,NULL)""",
            (olt.id, agora_s, card["cpu"], card["mem_total_mb"], card["mem_livre_mb"], card["mem_uso"],
             max(temps) if temps else None, card["uptime_s"], iso(boot), json.dumps(shelf["ventoinhas"]),
             json.dumps([]), json.dumps(fw), json.dumps(versao), json.dumps(shelf["sensores"])),
        )
        for porta, sfp in sfps.items():
            if porta in olt.portas_pon:
                _gravar_sfp(c, olt.id, porta, agora_s, {k: v for k, v in sfp.items() if k != "estado"})
        c.execute("UPDATE olts SET hostname = ? WHERE id = ?", (estado.hostname, olt.id))
    return {"portas_sfp": len(sfps), "sensores": len(shelf["sensores"])}


# ------------------------------------------------------------------ ONUs


def _sn(serial: str, vendor: str | None, anterior: str | None) -> str:
    """Serial completo (vendor + 8 hex), como nos outros fabricantes. Sem vendor
    na leitura, aproveita o já conhecido se for a mesma ONU."""
    if vendor:
        return f"{vendor.upper()}{serial}"
    if anterior and anterior.upper().endswith(serial):
        return anterior
    return serial


def _gravar_onus(c, olt: OltConfig, porta: int, lista: list[dict], inv: dict[int, dict],
                 descricoes: dict, agora) -> None:
    agora_s = iso(agora)
    antes = {r["onu_id"]: r["sn"] for r in c.execute(
        "SELECT onu_id, sn FROM onus WHERE olt_id = ? AND porta = ?", (olt.id, porta))}
    for o in lista:
        i = inv.get(o["onu_id"]) if inv.get(o["onu_id"], {}).get("serial") == o["serial"] else None
        sn = _sn(o["serial"], i["vendor"] if i else None, antes.get(o["onu_id"]))
        last_up = _local(agora - timedelta(seconds=o["online_seg"])) if o["online_seg"] else None
        c.execute(
            """INSERT INTO onus (olt_id, porta, onu_id, sn, descricao, control_flag, run_state, config_state,
                                 last_down_cause, distancia_m, last_up, online_seg, modelo_onu, versao_onu,
                                 primeiro_visto, visto_em, sn_desde)
               VALUES (?,?,?,?,?,NULL,?,?,?,?,?,?,?,?,?,?,?)
               ON CONFLICT(olt_id, porta, onu_id) DO UPDATE SET
                 sn = excluded.sn, run_state = excluded.run_state, config_state = excluded.config_state,
                 -- online: guarda o último motivo de queda conhecido
                 last_down_cause = COALESCE(excluded.last_down_cause,
                                            CASE WHEN onus.sn = excluded.sn THEN onus.last_down_cause END),
                 distancia_m = COALESCE(excluded.distancia_m, CASE WHEN onus.sn = excluded.sn THEN onus.distancia_m END),
                 last_up = COALESCE(excluded.last_up, CASE WHEN onus.sn = excluded.sn THEN onus.last_up END),
                 online_seg = excluded.online_seg,
                 modelo_onu = COALESCE(excluded.modelo_onu, CASE WHEN onus.sn = excluded.sn THEN onus.modelo_onu END),
                 versao_onu = COALESCE(excluded.versao_onu, CASE WHEN onus.sn = excluded.sn THEN onus.versao_onu END),
                 descricao = COALESCE(excluded.descricao, CASE WHEN onus.sn = excluded.sn THEN onus.descricao END),
                 visto_em = excluded.visto_em, detalhe_em = excluded.visto_em,
                 sn_desde = CASE WHEN onus.sn = excluded.sn THEN onus.sn_desde ELSE excluded.sn_desde END""",
            (olt.id, porta, o["onu_id"], sn, descricoes.get((porta, o["onu_id"])), o["run_state"], o["omci"],
             o["last_down_cause"], o["distancia_m"], last_up, o["online_seg"], i["modelo"] if i else None,
             i["versao_sw"] if i else None, agora_s, agora_s, agora_s),
        )
        if o["run_state"] == "online":
            c.execute("INSERT INTO sinais_onu (olt_id, porta, onu_id, coletado_em, rx) VALUES (?,?,?,?,?)",
                      (olt.id, porta, o["onu_id"], agora_s, o["rx"]))
            if o["rx_olt"] is not None:
                c.execute("INSERT INTO sinais_olt (olt_id, porta, onu_id, coletado_em, rx_olt) VALUES (?,?,?,?,?)",
                          (olt.id, porta, o["onu_id"], agora_s, o["rx_olt"]))


def coletar_onus(s: SessaoIntelbras, olt: OltConfig, banco: Banco, estado: EstadoOlt,
                 portas: list[int] | None = None) -> dict:
    total = removidas = 0
    try:
        descricoes = p.descricoes(s.executar("onu description show"))
    except ErroCli as e:
        log.warning("[%s] onu description show: %s", olt.id, e)
        descricoes = {}
    for porta in portas or olt.portas_pon:
        lista, totais = p.onus_status(s.executar(f"onu status gpon {porta}"))
        inv = p.inventario(s.executar(f"onu inventory gpon {porta}")) if any(
            o["run_state"] == "online" for o in lista) else {}
        agora = agora_utc()
        with banco.conexao() as c:
            _gravar_onus(c, olt, porta, lista, inv, descricoes, agora)
            if totais:
                c.execute("INSERT INTO pon_resumo (olt_id, porta, coletado_em, total, online) VALUES (?,?,?,?,?)",
                          (olt.id, porta, iso(agora), totais["total"], totais["online"]))
            # Só apaga ONUs sumidas com a lista inteira (bate com o rodapé).
            if totais and totais["total"] == len(lista):
                removidas += len(remover_ausentes(c, olt.id, porta, {o["onu_id"] for o in lista}))
        total += len(lista)
    return {"onus": total, "removidas": removidas}


def consultar_onu(s: SessaoIntelbras, olt: OltConfig, banco: Banco, estado: EstadoOlt, porta: int,
                  onu_id: int) -> dict:
    """Leitura sob demanda de uma ONU (tela de detalhe → "Atualizar agora")."""
    lista, _ = p.onus_status(s.executar(f"onu status gpon {porta} onu {onu_id}"))
    online = bool(lista) and lista[0]["run_state"] == "online"
    inv = p.inventario(s.executar(f"onu inventory gpon {porta} onu {onu_id}")) if online else {}
    with banco.conexao() as c:
        _gravar_onus(c, olt, porta, lista, inv, {}, agora_utc())
    return {"status": lista[0] if lista else None, "inventario": inv.get(onu_id)}
