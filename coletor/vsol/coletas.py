"""Coletas da VSOL V1600G (ver NOTAS_VSOL.md), por PON. Quedas com hora e motivo do `time-stamp`;
ONU offline = alarme ativo. RX na ONU e na OLT do `rx-power`."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

from .. import alarmes as cat
from ..coletas import EstadoOlt, _gravar_sfp, ler_eth
from ..config import OltConfig
from ..db import Banco, agora_utc, iso, remover_ausentes
from . import parsers as p
from .sessao import SessaoVsol

FUSO_PADRAO = timezone(timedelta(hours=-3))
MOTIVO = {"dying-gasp": "Dying gasp", "LOS": "LOS"}


def _relogio(s: SessaoVsol, estado: EstadoOlt) -> datetime | None:
    rel = p.relogio(s.executar("show time"), s.executar("show sys timezone"))
    if rel:
        estado.fuso = rel.tzinfo  # type: ignore[assignment]
        estado.desvio_s = (rel - agora_utc()).total_seconds()
    estado.hostname = s.hostname
    return rel


def _utc(local: datetime | None, estado: EstadoOlt) -> datetime | None:
    if local is None:
        return None
    return (local.replace(tzinfo=estado.fuso or FUSO_PADRAO) - timedelta(seconds=estado.desvio_s or 0)
            ).astimezone(timezone.utc)


def _txt(dt: datetime | None) -> str | None:
    return dt.strftime("%Y-%m-%d %H:%M:%S") if dt else None


def _mensagem_queda(causa: str | None) -> str:
    return f"ONU caiu ({MOTIVO.get(causa, causa)})" if causa else "ONU caiu"


def _evento(c, olt_id: str, porta: int, onu: int, local: datetime, utc: datetime | None, mensagem: str,
            tipo: str) -> int:
    cl = cat.classificar(mensagem)
    data = _txt(local)
    return c.execute(
        """INSERT OR IGNORE INTO alarmes_eventos
           (olt_id, chave, data_olt, data_utc, data_estimada, porta, onu_id, uni, mensagem, codigo, acao,
            severidade, visto_em)
           VALUES (?,?,?,?,0,?,?,NULL,?,?,?,?,?)""",
        (olt_id, f"{data}|{porta}|{onu}||{tipo}", data, iso(utc), porta, onu, mensagem, cl.codigo, cl.acao,
         cl.severidade, iso(agora_utc())),
    ).rowcount


def _gravar(c, olt: OltConfig, porta: int, lista: list[dict], hor: dict[int, dict], estado: EstadoOlt,
            agora: datetime, extra: dict[int, dict] | None = None, lista_completa: bool = True) -> int:
    """Grava as ONUs da porta, os eventos de queda/volta do time-stamp e os alarmes ativos."""
    agora_s = iso(agora)
    extra = extra or {}
    eventos = 0
    for o in lista:
        h = hor.get(o["onu_id"], {})
        x = extra.get(o["onu_id"], {})
        causa = p.causa_queda(h.get("motivo")) if h.get("queda") else None
        if h.get("queda"):
            eventos += _evento(c, olt.id, porta, o["onu_id"], h["queda"], _utc(h["queda"], estado),
                               _mensagem_queda(causa), "queda")
        if h.get("registro") and h.get("queda") and h["registro"] > h["queda"]:
            eventos += _evento(c, olt.id, porta, o["onu_id"], h["registro"], _utc(h["registro"], estado),
                               "ONU voltou", "volta")
        online = o["run_state"] == "online"
        c.execute(
            """INSERT INTO onus (olt_id, porta, onu_id, sn, descricao, run_state, config_state, last_down_cause,
                                 last_down, last_dying_gasp, last_up, online_seg, distancia_m, modelo_onu,
                                 primeiro_visto, visto_em, sn_desde, detalhe_em)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
               ON CONFLICT(olt_id, porta, onu_id) DO UPDATE SET
                 sn = excluded.sn, run_state = excluded.run_state, config_state = excluded.config_state,
                 last_down_cause = excluded.last_down_cause, last_down = excluded.last_down,
                 last_dying_gasp = COALESCE(excluded.last_dying_gasp,
                                            CASE WHEN onus.sn = excluded.sn THEN onus.last_dying_gasp END),
                 last_up = excluded.last_up, online_seg = excluded.online_seg,
                 descricao = COALESCE(excluded.descricao, CASE WHEN onus.sn = excluded.sn THEN onus.descricao END),
                 distancia_m = COALESCE(excluded.distancia_m, CASE WHEN onus.sn = excluded.sn THEN onus.distancia_m END),
                 modelo_onu = COALESCE(excluded.modelo_onu, CASE WHEN onus.sn = excluded.sn THEN onus.modelo_onu END),
                 visto_em = excluded.visto_em, detalhe_em = excluded.visto_em,
                 portas_eth = CASE WHEN onus.sn = excluded.sn THEN onus.portas_eth END,
                 portas_eth_em = CASE WHEN onus.sn = excluded.sn THEN onus.portas_eth_em END,
                 sn_desde = CASE WHEN onus.sn = excluded.sn THEN onus.sn_desde ELSE excluded.sn_desde END""",
            (olt.id, porta, o["onu_id"], o["sn"], x.get("descricao"), o["run_state"], o["fase"], causa,
             _txt(h.get("queda")), _txt(h.get("queda")) if causa == "dying-gasp" else None, _txt(h.get("registro")),
             h.get("online_seg") if online else None, x.get("distancia_m"), x.get("modelo"),
             agora_s, agora_s, agora_s, agora_s),
        )
    if not lista_completa:
        return eventos
    # ONU offline = alarme ativo com o motivo da última queda, até voltar.
    anteriores = {r["chave"]: r["primeiro_visto"] for r in c.execute(
        "SELECT chave, primeiro_visto FROM alarmes_ativos WHERE olt_id = ? AND porta = ?", (olt.id, porta))}
    c.execute("DELETE FROM alarmes_ativos WHERE olt_id = ? AND porta = ?", (olt.id, porta))
    for o in lista:
        if o["run_state"] == "online":
            continue
        h = hor.get(o["onu_id"], {})
        causa = p.causa_queda(h.get("motivo")) if h.get("queda") else None
        mensagem = _mensagem_queda(causa)
        cl = cat.classificar(mensagem)
        chave = f"{porta}|{o['onu_id']}|{o['sn']}|fora"
        c.execute(
            """INSERT INTO alarmes_ativos (olt_id, chave, data_olt, data_utc, data_estimada, porta, onu_id, uni,
                   mensagem, codigo, severidade, primeiro_visto, ultimo_visto)
               VALUES (?,?,?,?,?,?,?,NULL,?,?,?,?,?)""",
            (olt.id, chave, _txt(h.get("queda")) or _txt(agora.astimezone(FUSO_PADRAO)),
             iso(_utc(h.get("queda"), estado)) or agora_s, 0 if h.get("queda") else 1, porta, o["onu_id"],
             mensagem, cl.codigo, cl.severidade, anteriores.get(chave, agora_s), agora_s),
        )
    return eventos


def _porta(s: SessaoVsol, porta: int, completo: bool) -> tuple[list, dict, dict]:
    v = s.view_pon(porta)
    lista = p.estado(s.executar("show onu state", view=v))
    if not lista:
        return [], {}, {}
    hor = p.horarios(s.executar("show onu time-stamp", view=v))
    if not completo:
        return lista, hor, {}
    sinais = p.sinais(s.executar("show pon onu all rx-power", view=v))
    info = p.info(s.executar("show onu info", view=v))
    dist = p.distancias(s.executar("show onu 1-128 distance", view=v))
    desc = p.descricoes(s.executar("show onu 1-128 desc", view=v))
    extra = {o["onu_id"]: {"modelo": info.get(o["onu_id"], {}).get("modelo"), "distancia_m": dist.get(o["onu_id"]),
                           "descricao": desc.get(o["onu_id"]), **sinais.get(o["onu_id"], {})} for o in lista}
    return lista, hor, extra


# ------------------------------------------------------------------ coletas


def coletar_alarmes(s: SessaoVsol, olt: OltConfig, banco: Banco, estado: EstadoOlt) -> dict:
    """Ciclo rápido: estado e time-stamp de cada PON (quedas com hora e motivo)."""
    _relogio(s, estado)
    ativos = eventos = 0
    for porta in olt.portas_pon:
        lista, hor, _ = _porta(s, porta, completo=False)
        with banco.conexao() as c:
            eventos += _gravar(c, olt, porta, lista, hor, estado, agora_utc())
        ativos += sum(o["run_state"] != "online" for o in lista)
    return {"ativos": ativos, "eventos_novos": eventos}


def coletar_onus(s: SessaoVsol, olt: OltConfig, banco: Banco, estado: EstadoOlt,
                 portas: list[int] | None = None) -> dict:
    total = eventos = removidas = sinais = 0
    for porta in portas or olt.portas_pon:
        lista, hor, extra = _porta(s, porta, completo=True)
        agora = agora_utc()
        agora_s = iso(agora)
        with banco.conexao() as c:
            eventos += _gravar(c, olt, porta, lista, hor, estado, agora, extra)
            linhas = [(olt.id, porta, i, agora_s, x["rx"], x["rx_olt"]) for i, x in extra.items()
                      if x.get("rx") is not None or x.get("rx_olt") is not None]
            c.executemany("INSERT INTO sinais_onu (olt_id, porta, onu_id, coletado_em, rx) VALUES (?,?,?,?,?)",
                          [ln[:5] for ln in linhas if ln[4] is not None])
            c.executemany("INSERT INTO sinais_olt (olt_id, porta, onu_id, coletado_em, rx_olt) VALUES (?,?,?,?,?)",
                          [(*ln[:4], ln[5]) for ln in linhas if ln[5] is not None])
            c.execute("INSERT INTO pon_resumo (olt_id, porta, coletado_em, total, online) VALUES (?,?,?,?,?)",
                      (olt.id, porta, agora_s, len(lista), sum(o["run_state"] == "online" for o in lista)))
            # Lista vazia pode ser leitura falha: só apaga com ONUs listadas.
            if lista:
                removidas += len(remover_ausentes(c, olt.id, porta, {o["onu_id"] for o in lista}))
        total += len(lista)
        sinais += len(linhas)
    return {"onus": total, "sinais": sinais, "eventos_novos": eventos, "removidas": removidas}


def coletar_sistema(s: SessaoVsol, olt: OltConfig, banco: Banco, estado: EstadoOlt) -> dict:
    rel = _relogio(s, estado)
    ver = p.versao(s.executar("show version"))
    uso_cpu = p.cpu(s.executar("show sys cpu-usage"))
    mem = p.memoria(s.executar("show sys mem"))
    up = p.uptime(s.executar("show sys running-time"))
    fan = p.ventilacao(s.executar("show fan"))
    fontes = p.fontes(s.executar("show sys power"))
    sfps = {porta: p.sfp_pon(s.executar("show pon optical transceiver", view=s.view_pon(porta)))
            for porta in olt.portas_pon}
    agora = agora_utc()
    boot = agora - timedelta(seconds=up) if up else None
    estado.boot_utc = boot
    versao = {"hardware": ver["modelo"] or olt.modelo, "firmware": ver["firmware"], "web": None}
    agora_s = iso(agora)
    with banco.conexao() as c:
        c.execute(
            """INSERT INTO olt_status
               (olt_id, coletado_em, cpu, load1, load5, load15, mem_total_mb, mem_livre_mb, mem_uso, temp_placa,
                uptime_s, boot_em, relogio_olt, desvio_relogio_s, ventoinhas, fontes, firmware, versao)
               VALUES (?,?,?,NULL,NULL,NULL,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (olt.id, agora_s, uso_cpu, mem["total_mb"], mem["livre_mb"], mem["uso"], fan["temp"], up, iso(boot),
             rel.isoformat() if rel else None, estado.desvio_s, json.dumps(fan["ventoinhas"]), json.dumps(fontes),
             json.dumps(ver), json.dumps(versao)),
        )
        for porta, sfp in sfps.items():
            _gravar_sfp(c, olt.id, porta, agora_s, sfp)
        c.execute("UPDATE olts SET hostname = ? WHERE id = ?", (estado.hostname, olt.id))
    return {"portas_sfp": len(sfps), "desvio_relogio_s": estado.desvio_s}


def ler_portas_eth(s: SessaoVsol, olt: OltConfig, banco: Banco, estado: EstadoOlt, porta: int, onu_id: int) -> dict:
    """Só as portas LAN (abrir a ONU); offline devolve a última leitura (ler_eth)."""
    return ler_eth(banco, olt, porta, onu_id, lambda: p.portas_eth(
        s.executar(f"show onu {onu_id} eth", view=s.view_pon(porta), timeout=40)))


def consultar_onu(s: SessaoVsol, olt: OltConfig, banco: Banco, estado: EstadoOlt, porta: int, onu_id: int,
                  eth: bool = False) -> dict:
    v = s.view_pon(porta)
    lista = [o for o in p.estado(s.executar("show onu state", view=v)) if o["onu_id"] == onu_id]
    hor = p.horarios(s.executar(f"show onu {onu_id} time-stamp", view=v))
    sg = p.sinais(s.executar(f"show pon onu {onu_id} rx-power", view=v)).get(onu_id, {})
    dist = p.distancias(s.executar(f"show onu {onu_id} distance", view=v)).get(onu_id)
    agora = agora_utc()
    with banco.conexao() as c:
        _gravar(c, olt, porta, lista, hor, estado, agora, {onu_id: {"distancia_m": dist}}, lista_completa=False)
        if sg.get("rx") is not None:
            c.execute("INSERT INTO sinais_onu (olt_id, porta, onu_id, coletado_em, rx) VALUES (?,?,?,?,?)",
                      (olt.id, porta, onu_id, iso(agora), sg["rx"]))
        if sg.get("rx_olt") is not None:
            c.execute("INSERT INTO sinais_olt (olt_id, porta, onu_id, coletado_em, rx_olt) VALUES (?,?,?,?,?)",
                      (olt.id, porta, onu_id, iso(agora), sg["rx_olt"]))
    if eth:
        ler_portas_eth(s, olt, banco, estado, porta, onu_id)
    return {"status": lista[0] if lista else None, "horarios": hor.get(onu_id), "sinal": sg, "distancia_m": dist}
