"""Coletas da Intelbras 4840E (EPON). Mesmas tabelas dos outros fabricantes.

Estratégia (ver NOTAS_INTELBRAS_EPON.md):
- `show onu-status`: todas as PONs num comando (~2 s). Serial = MAC sem ":".
- `show onu-optical-info`: sinal na ONU de todas as ONUs online (~3 s).
- Sem lista de alarmes nem motivo de queda. Queda = Up→Down entre leituras
  (hora estimada); volta = Down→Up com a hora do RegisterTime.
- Sem RX confiável na OLT por ONU (`show opm-rx-power` repete o RX da PON).
- Datas da OLT corrigidas pelo desvio do `show clock`.
"""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

from ..coletas import EstadoOlt, _gravar_sfp
from ..config import OltConfig
from ..db import Banco, agora_utc, iso, remover_ausentes
from . import parsers as p
from .sessao import SessaoIntelbrasEpon

FUSO_PADRAO = timezone(timedelta(hours=-3))


def _relogio(s: SessaoIntelbrasEpon, estado: EstadoOlt) -> datetime | None:
    rel = p.relogio(s.executar("show clock"))
    if rel:
        estado.fuso = rel.tzinfo  # type: ignore[assignment]
        estado.desvio_s = (rel - agora_utc()).total_seconds()
    estado.hostname = s.hostname
    return rel


def _utc(local: datetime | None, estado: EstadoOlt) -> datetime | None:
    """Hora da OLT (sem fuso) → UTC real, descontando o desvio do relógio."""
    if local is None:
        return None
    return (local.replace(tzinfo=estado.fuso or FUSO_PADRAO) - timedelta(seconds=estado.desvio_s or 0)
            ).astimezone(timezone.utc)


def _local(dt: datetime | None) -> str | None:
    return dt.astimezone(FUSO_PADRAO).strftime("%Y-%m-%d %H:%M:%S") if dt else None


def _evento(c, olt_id: str, porta: int, onu: int, quando: datetime, estimada: bool, mensagem: str,
            acao: str, sev: str) -> int:
    data = _local(quando)
    return c.execute(
        """INSERT OR IGNORE INTO alarmes_eventos
           (olt_id, chave, data_olt, data_utc, data_estimada, porta, onu_id, uni, mensagem, codigo, acao,
            severidade, visto_em)
           VALUES (?,?,?,?,?,?,?,NULL,?,'queda',?,?,?)""",
        (olt_id, f"{data}|{porta}|{onu}||{acao}", data, iso(quando), int(estimada), porta, onu, mensagem, acao,
         sev, iso(agora_utc())),
    ).rowcount


def _gravar_status(c, olt: OltConfig, lista: list[dict], estado: EstadoOlt, agora: datetime,
                   lista_completa: bool = True) -> dict:
    """Atualiza as ONUs e registra quedas/voltas pela mudança de estado.
    `lista_completa`: refaz os alarmes ativos (só com a lista de todas as ONUs)."""
    agora_s = iso(agora)
    antes = {(r["porta"], r["onu_id"]): dict(r) for r in c.execute(
        "SELECT porta, onu_id, sn, run_state FROM onus WHERE olt_id = ?", (olt.id,))}
    quedas = voltas = 0
    for o in lista:
        if o["porta"] not in olt.portas_pon:
            continue
        reg = _utc(o["registro_local"], estado) if o["run_state"] == "online" else None
        a = antes.get((o["porta"], o["onu_id"]))
        mesma = a is not None and a["sn"] == o["sn"]
        caiu = mesma and a["run_state"] == "online" and o["run_state"] != "online"
        if caiu:
            quedas += _evento(c, olt.id, o["porta"], o["onu_id"], agora, True, "ONU caiu", "alarme", "maior")
        elif mesma and a["run_state"] != "online" and o["run_state"] == "online" and reg:
            voltas += _evento(c, olt.id, o["porta"], o["onu_id"], reg, False, "ONU voltou", "normalizou", "info")
        c.execute(
            """INSERT INTO onus (olt_id, porta, onu_id, sn, run_state, distancia_m, last_up, last_down, online_seg,
                                 versao_onu, primeiro_visto, visto_em, sn_desde, detalhe_em)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
               ON CONFLICT(olt_id, porta, onu_id) DO UPDATE SET
                 sn = excluded.sn, run_state = excluded.run_state,
                 distancia_m = COALESCE(excluded.distancia_m, CASE WHEN onus.sn = excluded.sn THEN onus.distancia_m END),
                 last_up = COALESCE(excluded.last_up, CASE WHEN onus.sn = excluded.sn THEN onus.last_up END),
                 last_down = COALESCE(excluded.last_down, CASE WHEN onus.sn = excluded.sn THEN onus.last_down END),
                 online_seg = excluded.online_seg,
                 versao_onu = COALESCE(excluded.versao_onu, CASE WHEN onus.sn = excluded.sn THEN onus.versao_onu END),
                 visto_em = excluded.visto_em, detalhe_em = excluded.visto_em,
                 sn_desde = CASE WHEN onus.sn = excluded.sn THEN onus.sn_desde ELSE excluded.sn_desde END""",
            (olt.id, o["porta"], o["onu_id"], o["sn"], o["run_state"], o["distancia_m"], _local(reg),
             _local(agora) if caiu else None, int((agora - reg).total_seconds()) if reg else None, o["versao"],
             agora_s, agora_s, agora_s, agora_s),
        )
    if not lista_completa:
        return {"quedas": quedas, "voltas": voltas}
    # ONU fora do ar = alarme ativo, enquanto não voltar.
    anteriores = {r["chave"]: dict(r) for r in c.execute(
        "SELECT chave, data_olt, data_utc, primeiro_visto FROM alarmes_ativos WHERE olt_id = ?", (olt.id,))}
    c.execute("DELETE FROM alarmes_ativos WHERE olt_id = ?", (olt.id,))
    for o in lista:
        if o["run_state"] == "online" or o["porta"] not in olt.portas_pon:
            continue
        chave = f"{o['porta']}|{o['onu_id']}|{o['sn']}|fora"
        ant = anteriores.get(chave, {})
        c.execute(
            """INSERT INTO alarmes_ativos (olt_id, chave, data_olt, data_utc, data_estimada, porta, onu_id, uni,
                   mensagem, codigo, severidade, primeiro_visto, ultimo_visto)
               VALUES (?,?,?,?,1,?,?,NULL,'ONU fora do ar','queda','maior',?,?)""",
            (olt.id, chave, ant.get("data_olt") or _local(agora), ant.get("data_utc") or agora_s, o["porta"],
             o["onu_id"], ant.get("primeiro_visto") or agora_s, agora_s),
        )
    return {"quedas": quedas, "voltas": voltas}


def _status(s: SessaoIntelbrasEpon, olt: OltConfig, banco: Banco, estado: EstadoOlt) -> tuple[list, dict, dict]:
    lista, totais = p.onus_status(s.executar("show onu-status"))
    agora = agora_utc()
    with banco.conexao() as c:
        r = _gravar_status(c, olt, lista, estado, agora)
        # Só apaga ONUs sumidas com a lista inteira (bate com o rodapé).
        if totais and totais["total"] == len(lista):
            r["removidas"] = sum(len(remover_ausentes(c, olt.id, porta, {o["onu_id"] for o in lista
                                                                         if o["porta"] == porta}))
                                 for porta in olt.portas_pon)
    return lista, (totais or {}), r


# ------------------------------------------------------------------ coletas


def coletar_alarmes(s: SessaoIntelbrasEpon, olt: OltConfig, banco: Banco, estado: EstadoOlt) -> dict:
    """Ciclo rápido: só o estado das ONUs, para registrar quedas e voltas."""
    _relogio(s, estado)
    lista, _, r = _status(s, olt, banco, estado)
    return {"ativos": sum(o["run_state"] != "online" for o in lista), **r}


def coletar_onus(s: SessaoIntelbrasEpon, olt: OltConfig, banco: Banco, estado: EstadoOlt,
                 portas: list[int] | None = None) -> dict:
    lista, _, r = _status(s, olt, banco, estado)
    sinais = p.optico(s.executar("show onu-optical-info"))
    agora_s = iso(agora_utc())
    with banco.conexao() as c:
        c.executemany(
            "INSERT INTO sinais_onu (olt_id, porta, onu_id, coletado_em, rx, tx, tensao, bias, temp) "
            "VALUES (?,?,?,?,?,?,?,?,?)",
            [(olt.id, porta, onu, agora_s, sg["rx"], sg["tx"], sg["tensao"], sg["bias"], sg["temp"])
             for (porta, onu), sg in sinais.items() if porta in olt.portas_pon],
        )
        for porta in olt.portas_pon:
            da_porta = [o for o in lista if o["porta"] == porta]
            c.execute("INSERT INTO pon_resumo (olt_id, porta, coletado_em, total, online) VALUES (?,?,?,?,?)",
                      (olt.id, porta, agora_s, len(da_porta), sum(o["run_state"] == "online" for o in da_porta)))
    return {"onus": len(lista), "sinais": len(sinais), **r}


def coletar_sistema(s: SessaoIntelbrasEpon, olt: OltConfig, banco: Banco, estado: EstadoOlt) -> dict:
    rel = _relogio(s, estado)
    ver = p.versao(s.executar("show version"))
    sis = p.sistema(s.executar("show system"))
    uso_cpu = p.cpu(s.executar("show cpu-utilization"))
    mem = p.memoria(s.executar("show memory"))
    sfps = {porta: p.sfp_pon(s.executar("show opm diagnosis", view=s.view_pon(porta)))
            for porta in olt.portas_pon}
    agora = agora_utc()
    boot = agora - timedelta(seconds=sis["uptime_s"]) if sis["uptime_s"] else None
    estado.boot_utc = boot
    versao = {"hardware": sis["produto"] or olt.modelo, "firmware": ver["firmware"], "web": None}
    agora_s = iso(agora)
    with banco.conexao() as c:
        c.execute(
            """INSERT INTO olt_status
               (olt_id, coletado_em, cpu, load1, load5, load15, mem_total_mb, mem_livre_mb, mem_uso, temp_placa,
                uptime_s, boot_em, relogio_olt, desvio_relogio_s, ventoinhas, fontes, firmware, versao)
               VALUES (?,?,?,NULL,NULL,NULL,?,?,?,NULL,?,?,?,?,'[]','[]',?,?)""",
            (olt.id, agora_s, uso_cpu, mem["total_mb"], mem["livre_mb"], mem["uso"], sis["uptime_s"], iso(boot),
             rel.isoformat() if rel else None, estado.desvio_s, json.dumps(ver), json.dumps(versao)),
        )
        for porta, sfp in sfps.items():
            _gravar_sfp(c, olt.id, porta, agora_s, sfp)
        c.execute("UPDATE olts SET hostname = ? WHERE id = ?", (estado.hostname, olt.id))
    return {"portas_sfp": len(sfps), "desvio_relogio_s": estado.desvio_s}


def consultar_onu(s: SessaoIntelbrasEpon, olt: OltConfig, banco: Banco, estado: EstadoOlt, porta: int,
                  onu_id: int) -> dict:
    lista, _ = p.onus_status(s.executar(f"show onu-status 0/{porta}/{onu_id}"))
    sg = p.optico(s.executar(f"show onu-optical-info pon {porta}")).get((porta, onu_id))
    agora = agora_utc()
    with banco.conexao() as c:
        r = _gravar_status(c, olt, lista, estado, agora, lista_completa=False) if lista else {}
        if sg:
            c.execute("INSERT INTO sinais_onu (olt_id, porta, onu_id, coletado_em, rx, tx, tensao, bias, temp) "
                      "VALUES (?,?,?,?,?,?,?,?,?)",
                      (olt.id, porta, onu_id, iso(agora), sg["rx"], sg["tx"], sg["tensao"], sg["bias"], sg["temp"]))
    return {"status": lista[0] if lista else None, "sinal": sg, **r}
