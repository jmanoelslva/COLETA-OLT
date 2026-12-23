"""Coletas da ZTE C610 (ver NOTAS_ZTE.md). Uma placa GPON por cadastro (`frame_slot` "1/3"; "0/0" descobre
pelo `show card`). Motivo da ONU fora = fase; quedas pelo histórico de alarmes. Hora local UTC−3."""

from __future__ import annotations

import json
import logging
from datetime import datetime, timedelta, timezone

from .. import alarmes as cat
from ..cdata.parsers import ErroCli
from ..coletas import EstadoOlt, _gravar_sfp, ler_eth
from ..config import OltConfig
from ..db import Banco, agora_utc, iso, remover_ausentes
from ..integracao import CODIGOS_QUEDA
from . import parsers as p
from .sessao import SessaoZte

log = logging.getLogger(__name__)

FUSO = timezone(timedelta(hours=-3))
DETALHES_POR_CICLO = 40
NIVEL = {1: "critico", 2: "maior", 3: "menor", 4: "menor", 5: "info"}
# Mesma queda vista no alarme e no detail-info: tolerância entre as horas.
JANELA_S = 180
CAUSA_MSG = {"dying-gasp": "Dying gasp", "LOS": "LOS"}


# Serial ausente em uma das leituras não é troca de ONU.
MESMA_ONU = "COALESCE(onus.sn = excluded.sn, 1)"


def _placa(s: SessaoZte, olt: OltConfig, estado: EstadoOlt) -> str:
    """"shelf/slot" da placa GPON: do cadastro ou, no padrão "0/0", do `show card`."""
    if olt.frame_slot != "0/0":
        return olt.frame_slot
    if "placa" not in estado.extras:
        gpon = [c for c in p.placas(s.executar("show card"))
                if c["portas"] >= 8 and c["status"] == "INSERVICE" and not c["tipo"].startswith(("GM", "SC"))]
        if not gpon:
            raise ErroCli("nenhuma placa GPON em serviço no `show card`")
        estado.extras["placa"] = f"{gpon[0]['shelf']}/{gpon[0]['slot']}"
    return estado.extras["placa"]


def _utc(local: datetime | None) -> datetime | None:
    return local.replace(tzinfo=FUSO).astimezone(timezone.utc) if local else None


def _txt(dt: datetime | None) -> str | None:
    return dt.strftime("%Y-%m-%d %H:%M:%S") if dt else None


def _classificar(a: dict) -> tuple[cat.Classificacao, str]:
    cl = cat.classificar(a["mensagem"])
    return cl, (NIVEL.get(a["nivel"], "menor") if cl.codigo == "outro" else cl.severidade)


def _vizinhos(olt_id: str, porta, onu_id, quando: datetime, acao: str, so_detalhe: bool) -> tuple[str, tuple]:
    """WHERE de eventos de queda/volta da mesma ONU a até JANELA_S do instante (hora local)."""
    return ("FROM alarmes_eventos WHERE olt_id = ? AND porta = ? AND onu_id = ? AND acao = ? "
            f"AND codigo IN ({','.join('?' * len(CODIGOS_QUEDA))}) AND data_utc BETWEEN ? AND ?"
            + (" AND chave LIKE 'detalhe|%'" if so_detalhe else "")), \
        (olt_id, porta, onu_id, acao, *CODIGOS_QUEDA, iso(_utc(quando - timedelta(seconds=JANELA_S))),
         iso(_utc(quando + timedelta(seconds=JANELA_S))))


def _gravar_historico(c, olt_id: str, porta: int, onu_id: int, hist: list[dict]) -> int:
    """Entradas/saídas do detail-info viram quedas e voltas, sem repetir as do histórico de alarmes."""
    novos = 0
    for h in hist:
        for quando, acao in ((h["saiu"], "alarme"), (h["entrou"], "normalizou")):
            if not quando:
                continue
            sql, args = _vizinhos(olt_id, porta, onu_id, quando, acao, False)
            if c.execute(f"SELECT 1 {sql} LIMIT 1", args).fetchone():
                continue
            if acao == "alarme":
                causa = p.causa_queda(h["causa"])
                msg = f"ONU caiu ({CAUSA_MSG.get(causa, causa or 'motivo desconhecido')})"
            else:
                msg = "ONU voltou"
            cl = cat.classificar(msg)
            novos += c.execute(
                """INSERT OR IGNORE INTO alarmes_eventos
                   (olt_id, chave, data_olt, data_utc, data_estimada, porta, onu_id, uni, mensagem, codigo, acao,
                    severidade, visto_em)
                   VALUES (?,?,?,?,0,?,?,NULL,?,?,?,?,?)""",
                (olt_id, f"detalhe|{porta}|{onu_id}|{_txt(quando)}|{acao}", _txt(quando), iso(_utc(quando)),
                 porta, onu_id, msg, cl.codigo, acao, "info" if acao == "normalizou" else cl.severidade,
                 iso(agora_utc())),
            ).rowcount
    return novos


def _evento(c, olt_id: str, a: dict, normalizou: bool) -> int:
    cl, sev = _classificar(a)
    quando = a["fim"] if normalizou else a["inicio"]
    # Alarme tem a hora exata: substitui a mesma queda/volta vinda do detail-info.
    if quando and a["onu_id"] is not None and cl.codigo in CODIGOS_QUEDA:
        sql, args = _vizinhos(olt_id, a["porta"], a["onu_id"], quando,
                              "normalizou" if normalizou else "alarme", True)
        c.execute(f"DELETE {sql}", args)
    return c.execute(
        """INSERT OR IGNORE INTO alarmes_eventos
           (olt_id, chave, data_olt, data_utc, data_estimada, porta, onu_id, uni, mensagem, codigo, acao,
            severidade, visto_em)
           VALUES (?,?,?,?,0,?,?,NULL,?,?,?,?,?)""",
        (olt_id, f"{a['id']}|{'normalizou' if normalizou else 'alarme'}", _txt(quando), iso(_utc(quando)),
         a["porta"], a["onu_id"], f"{a['mensagem']} (normalizou)" if normalizou else a["mensagem"], cl.codigo,
         "normalizou" if normalizou else "alarme", "info" if normalizou else sev, iso(agora_utc())),
    ).rowcount


# ------------------------------------------------------------------ coletas


def coletar_alarmes(s: SessaoZte, olt: OltConfig, banco: Banco, estado: EstadoOlt) -> dict:
    ativos = p.alarmes(s.executar("show alarm current"))
    desde = (datetime.now(FUSO) - timedelta(days=1)).strftime("%m-%d-%Y")
    historico = p.alarmes(s.executar(f"show alarm history start-time {desde} 00:00:00"))
    agora_s = iso(agora_utc())
    novos = 0
    with banco.conexao() as c:
        for a in historico:
            novos += _evento(c, olt.id, a, False)
            if a["fim"]:
                novos += _evento(c, olt.id, a, True)
        anteriores = {r["chave"]: r["primeiro_visto"] for r in c.execute(
            "SELECT chave, primeiro_visto FROM alarmes_ativos WHERE olt_id = ?", (olt.id,))}
        c.execute("DELETE FROM alarmes_ativos WHERE olt_id = ?", (olt.id,))
        for a in ativos:
            novos += _evento(c, olt.id, a, False)
            cl, sev = _classificar(a)
            chave = str(a["id"])
            c.execute(
                """INSERT OR REPLACE INTO alarmes_ativos (olt_id, chave, data_olt, data_utc, data_estimada, porta,
                       onu_id, uni, mensagem, codigo, severidade, primeiro_visto, ultimo_visto)
                   VALUES (?,?,?,?,0,?,?,NULL,?,?,?,?,?)""",
                (olt.id, chave, _txt(a["inicio"]), iso(_utc(a["inicio"])), a["porta"], a["onu_id"], a["mensagem"],
                 cl.codigo, sev, anteriores.get(chave, agora_s), agora_s),
            )
    return {"ativos": len(ativos), "historico_lido": len(historico), "eventos_novos": novos}


def _gravar_onus(c, olt: OltConfig, porta: int, lista: list[dict], base: dict, agora_s: str) -> None:
    for o in lista:
        b = base.get(o["onu_id"], {})
        c.execute(
            f"""INSERT INTO onus (olt_id, porta, onu_id, sn, run_state, config_state, last_down_cause, modelo_onu,
                                 primeiro_visto, visto_em, sn_desde)
               VALUES (?,?,?,?,?,?,?,?,?,?,?)
               ON CONFLICT(olt_id, porta, onu_id) DO UPDATE SET
                 sn = COALESCE(excluded.sn, onus.sn), run_state = excluded.run_state,
                 config_state = excluded.config_state,
                 -- online: guarda o último motivo de queda conhecido
                 last_down_cause = COALESCE(excluded.last_down_cause,
                                            CASE WHEN {MESMA_ONU} THEN onus.last_down_cause END),
                 modelo_onu = COALESCE(excluded.modelo_onu, CASE WHEN {MESMA_ONU} THEN onus.modelo_onu END),
                 -- ONU trocada: nome e distância do cliente anterior não valem mais
                 descricao = CASE WHEN {MESMA_ONU} THEN onus.descricao END,
                 distancia_m = CASE WHEN {MESMA_ONU} THEN onus.distancia_m END,
                 visto_em = excluded.visto_em,
                 detalhe_em = CASE WHEN {MESMA_ONU} THEN onus.detalhe_em END,
                 last_dying_gasp = CASE WHEN {MESMA_ONU} THEN onus.last_dying_gasp END,
                 portas_eth = CASE WHEN {MESMA_ONU} THEN onus.portas_eth END,
                 portas_eth_em = CASE WHEN {MESMA_ONU} THEN onus.portas_eth_em END,
                 historico_olt = CASE WHEN {MESMA_ONU} THEN onus.historico_olt END,
                 sn_desde = CASE WHEN {MESMA_ONU} THEN onus.sn_desde ELSE excluded.sn_desde END""",
            (olt.id, porta, o["onu_id"], b.get("sn"), o["run_state"], o["fase"], o["last_down_cause"],
             b.get("modelo"), agora_s, agora_s, agora_s),
        )


def coletar_onus(s: SessaoZte, olt: OltConfig, banco: Banco, estado: EstadoOlt,
                 portas: list[int] | None = None) -> dict:
    placa = _placa(s, olt, estado)
    total = removidas = sinais = 0
    for porta in portas or olt.portas_pon:
        pon = f"gpon_olt-{placa}/{porta}"
        lista = p.estado(s.executar(f"show gpon onu state {pon}"))
        if not lista:
            continue
        base = p.base(s.executar(f"show gpon onu baseinfo {pon}"))
        rx = p.potencias(s.executar(f"show pon power onu-rx {pon}"))
        rx_olt = p.potencias(s.executar(f"show pon power olt-rx {pon}"))
        agora_s = iso(agora_utc())
        with banco.conexao() as c:
            _gravar_onus(c, olt, porta, lista, base, agora_s)
            linhas_rx = [(olt.id, porta, i, agora_s, v) for i, v in rx.items() if v is not None]
            linhas_olt = [(olt.id, porta, i, agora_s, v) for i, v in rx_olt.items() if v is not None]
            c.executemany("INSERT INTO sinais_onu (olt_id, porta, onu_id, coletado_em, rx) VALUES (?,?,?,?,?)",
                          linhas_rx)
            c.executemany("INSERT INTO sinais_olt (olt_id, porta, onu_id, coletado_em, rx_olt) VALUES (?,?,?,?,?)",
                          linhas_olt)
            c.execute("INSERT INTO pon_resumo (olt_id, porta, coletado_em, total, online) VALUES (?,?,?,?,?)",
                      (olt.id, porta, agora_s, len(lista), sum(o["run_state"] == "online" for o in lista)))
            removidas += len(remover_ausentes(c, olt.id, porta, {o["onu_id"] for o in lista}))
        total += len(lista)
        sinais += len(linhas_rx)
    _completar_detalhes(s, olt, banco, placa)
    return {"onus": total, "sinais": sinais, "removidas": removidas}


def _historico_json(hist: list[dict]) -> str | None:
    """Tabela Authpass/Offline/Cause da OLT, mais recente primeiro; hora local da OLT."""
    linhas = sorted(hist, key=lambda h: h["entrou"] or h["saiu"], reverse=True)
    return json.dumps([{"entrou": _txt(h["entrou"]), "saiu": _txt(h["saiu"]), "causa": p.causa_queda(h["causa"])}
                       for h in linhas]) if linhas else None


def _gravar_detalhe(c, olt: OltConfig, porta: int, onu_id: int, d: dict) -> None:
    c.execute(
        """UPDATE onus SET descricao = COALESCE(?, descricao), distancia_m = COALESCE(?, distancia_m),
               online_seg = ?, last_up = ?, last_down = ?,
               last_down_cause = COALESCE(?, last_down_cause),
               last_dying_gasp = COALESCE(?, last_dying_gasp), historico_olt = ?, detalhe_em = ?
           WHERE olt_id = ? AND porta = ? AND onu_id = ?""",
        (d["descricao"], d["distancia_m"], d["online_seg"] or None, _txt(d["ultima_entrada"]),
         _txt(d["ultima_saida"]), d["causa_saida"], _txt(d["ultimo_dying_gasp"]), _historico_json(d["historico"]),
         iso(agora_utc()), olt.id, porta, onu_id),
    )
    _gravar_historico(c, olt.id, porta, onu_id, d["historico"])


def _completar_detalhes(s: SessaoZte, olt: OltConfig, banco: Banco, placa: str) -> None:
    """Nome, distância e últimas quedas: sem detalhe primeiro, depois o mais antigo (> 24 h)."""
    vencido = iso(agora_utc() - timedelta(hours=24))
    with banco.conexao() as c:
        faltando = c.execute(
            "SELECT porta, onu_id FROM onus WHERE olt_id = ? AND (detalhe_em IS NULL OR detalhe_em < ?) "
            "ORDER BY detalhe_em, porta, onu_id LIMIT ?", (olt.id, vencido, DETALHES_POR_CICLO)).fetchall()
    for r in faltando:
        try:
            d = p.detalhe(s.executar(f"show gpon onu detail-info gpon_onu-{placa}/{r['porta']}:{r['onu_id']}"))
        except ErroCli as e:
            log.warning("[%s] detalhe ONU %s/%s: %s", olt.id, r["porta"], r["onu_id"], e)
            continue
        with banco.conexao() as c:
            _gravar_detalhe(c, olt, r["porta"], r["onu_id"], d)


def coletar_sistema(s: SessaoZte, olt: OltConfig, banco: Banco, estado: EstadoOlt) -> dict:
    placa = _placa(s, olt, estado)
    rel = p.relogio(s.executar("show clock"))
    sw = p.software(s.executar("show software"))
    proc = p.processador(s.executar("show processor"))
    temp = p.temperatura(s.executar(f"show temperature detail {placa.split('/')[0]}"))
    sfps = {porta: p.modulo_optico(s.executar(f"show optical-module-info gpon_olt-{placa}/{porta}"))
            for porta in olt.portas_pon}
    agora = agora_utc()
    if rel:
        estado.desvio_s = (rel.replace(tzinfo=FUSO) - agora).total_seconds()
    boot = agora - timedelta(seconds=sw["uptime_s"]) if sw["uptime_s"] else None
    estado.boot_utc = boot
    estado.hostname = s.hostname
    versao = {"hardware": sw["modelo"] or olt.modelo, "firmware": sw["firmware"], "web": None}
    agora_s = iso(agora)
    with banco.conexao() as c:
        c.execute(
            """INSERT INTO olt_status
               (olt_id, coletado_em, cpu, load1, load5, load15, mem_total_mb, mem_livre_mb, mem_uso, temp_placa,
                uptime_s, boot_em, relogio_olt, desvio_relogio_s, ventoinhas, fontes, firmware, versao, sensores)
               VALUES (?,?,?,NULL,NULL,NULL,?,?,?,?,?,?,?,?,'[]','[]',?,?,?)""",
            (olt.id, agora_s, proc["cpu"], proc["mem_total_mb"], proc["mem_livre_mb"], proc["mem_uso"],
             temp["placa"], sw["uptime_s"], iso(boot), rel.replace(tzinfo=FUSO).isoformat() if rel else None,
             estado.desvio_s, json.dumps(sw), json.dumps(versao),
             json.dumps([{"nome": "Ambiente", "temp": temp["ambiente"]}])),
        )
        for porta, sfp in sfps.items():
            _gravar_sfp(c, olt.id, porta, agora_s, sfp)
        c.execute("UPDATE olts SET hostname = ? WHERE id = ?", (estado.hostname, olt.id))
    return {"portas_sfp": len(sfps), "placa": placa}


def ler_portas_eth(s: SessaoZte, olt: OltConfig, banco: Banco, estado: EstadoOlt, porta: int, onu_id: int) -> dict:
    """Só as portas LAN (abrir a ONU); offline devolve a última leitura (ler_eth)."""
    placa = _placa(s, olt, estado)
    return ler_eth(banco, olt, porta, onu_id, lambda: p.portas_eth(
        s.executar(f"show gpon remote-onu interface eth gpon_onu-{placa}/{porta}:{onu_id}", timeout=40)))


def consultar_onu(s: SessaoZte, olt: OltConfig, banco: Banco, estado: EstadoOlt, porta: int, onu_id: int,
                  eth: bool = False) -> dict:
    placa = _placa(s, olt, estado)
    onu = f"gpon_onu-{placa}/{porta}:{onu_id}"
    pon = f"gpon_olt-{placa}/{porta}"
    lista = [o for o in p.estado(s.executar(f"show gpon onu state {pon}")) if o["onu_id"] == onu_id]
    base = p.base(s.executar(f"show gpon onu baseinfo {pon}"))
    d = p.detalhe(s.executar(f"show gpon onu detail-info {onu}"))
    sg = p.atenuacao(s.executar(f"show pon power attenuation {onu}")) if lista and lista[0]["run_state"] == "online" \
        else {"rx": None, "tx": None, "rx_olt": None}
    agora_s = iso(agora_utc())
    with banco.conexao() as c:
        _gravar_onus(c, olt, porta, lista, base, agora_s)
        _gravar_detalhe(c, olt, porta, onu_id, d)
        if sg["rx"] is not None:
            c.execute("INSERT INTO sinais_onu (olt_id, porta, onu_id, coletado_em, rx, tx) VALUES (?,?,?,?,?,?)",
                      (olt.id, porta, onu_id, agora_s, sg["rx"], sg["tx"]))
        if sg["rx_olt"] is not None:
            c.execute("INSERT INTO sinais_olt (olt_id, porta, onu_id, coletado_em, rx_olt) VALUES (?,?,?,?,?)",
                      (olt.id, porta, onu_id, agora_s, sg["rx_olt"]))
    if eth:
        ler_portas_eth(s, olt, banco, estado, porta, onu_id)
    return {"status": lista[0] if lista else None, "sinal": sg,
            "detalhe": {k: v for k, v in d.items() if k != "historico"}}
