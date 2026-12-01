"""ZTE C610: parsers e coletas contra fixtures reais anonimizadas."""

import json
import re
from datetime import datetime
from pathlib import Path

import pytest

from coletor import alarmes as cat
from coletor import db
from coletor.cdata.parsers import ErroCli
from coletor.coletas import EstadoOlt
from coletor.config import OltConfig
from coletor.zte import coletas as zt
from coletor.zte import parsers as p

FIX = Path(__file__).parent / "fixtures"


def fx(nome: str) -> str:
    return (FIX / f"zte_{nome}.txt").read_text(encoding="utf-8")


# ------------------------------------------------------------------ parsers


def test_onus_da_porta():
    est = p.estado(fx("estado"))
    assert len(est) == 22
    fora = {o["onu_id"]: o["last_down_cause"] for o in est if o["run_state"] != "online"}
    assert fora == {6: "LOS", 22: "dying-gasp"}
    base = p.base(fx("base"))
    assert len(base) == 22 and base[1]["modelo"] == "ZTE-F601" and base[1]["sn"].startswith("TEST")
    rx, rx_olt = p.potencias(fx("onu_rx")), p.potencias(fx("olt_rx"))
    assert len(rx) == len(rx_olt) == 22
    assert rx[6] is None and rx_olt[6] is None  # "N/A" e "no signal"
    assert rx_olt[1] == -25.785


def test_atenuacao_e_detalhe():
    assert p.atenuacao(fx("atenuacao")) == {"rx_olt": -22.269, "tx": 1.72, "rx": -21.136}
    d = p.detalhe(fx("detalhe"))
    assert (d["descricao"], d["distancia_m"], d["online_seg"]) == (None, 1993, 143 * 3600 + 55 * 60 + 57)
    assert d["ultima_entrada"] == datetime(2026, 11, 23, 14, 26, 58) and d["ultima_saida"] is None
    los = p.detalhe(fx("detalhe_los"))
    assert (los["fase"], los["distancia_m"], los["causa_saida"]) == ("LOS", 3784, "LOS")
    assert len(los["historico"]) == 10
    assert los["ultimo_dying_gasp"] == datetime(2026, 9, 29, 11, 7, 3)
    assert p.detalhe("  Online Duration:      2d 3h 0m 5s\n")["online_seg"] == 2 * 86400 + 3 * 3600 + 5


def test_portas_eth():
    assert p.portas_eth(fx("eth")) == [
        {"porta": 1, "tipo": None, "velocidade_mbps": 1000, "duplex": "full", "link": "up"}]
    assert p.portas_eth(fx("eth_sem_cabo")) == [
        {"porta": 1, "tipo": None, "velocidade_mbps": None, "duplex": None, "link": "down"}]
    travada = fx("eth").replace("Admin status   : unlock", "Admin status   : lock")
    assert p.portas_eth(travada)[0]["link"] == "disabled"


def test_alarmes():
    ativos = p.alarmes(fx("alarmes"))
    assert len(ativos) == 18
    a = ativos[0]
    assert (a["porta"], a["onu_id"], a["mensagem"], a["fim"]) == (5, 25, "GPON alarm link olt dgi", None)
    assert any(x["onu_id"] is None and "xgei" in x["mensagem"] for x in ativos)
    hist = p.alarmes(fx("historico"))
    assert len(hist) == 19 and all(h["fim"] for h in hist)
    assert cat.classificar("GPON alarm link olt dgi").codigo == "dgi"
    assert cat.classificar("GPON alarm link olt losi(lobi)").codigo == "losi"


def test_equipamento():
    gpon = [c for c in p.placas(fx("placas")) if c["portas"] == 16]
    assert gpon == [{"shelf": 1, "slot": 3, "tipo": "GVGH", "portas": 16, "status": "INSERVICE"}]
    assert p.processador(fx("processador")) == {"cpu": 22.0, "mem_total_mb": 4096.0, "mem_livre_mb": 2493.0,
                                                "mem_uso": 39.1}
    assert p.software(fx("software"))["firmware"] == "V1.2.2"
    assert p.temperatura(fx("temperatura")) == {"placa": 80, "ambiente": 38}
    sfp = p.modulo_optico(fx("sfp"))
    assert (sfp["temp"], sfp["tensao"], sfp["bias"], sfp["tx"]) == (43.531, 3.34, 11.52, 5.361)
    assert p.relogio(fx("relogio")) == datetime(2026, 11, 29, 14, 22, 16)


def test_erros():
    with pytest.raises(ErroCli):
        p.checar_erro(fx("erro"))
    p.checar_erro("%Error 230285: No related information to show.\n")  # porta vazia


# ------------------------------------------------------------------ coletas

RESPOSTAS = [
    (r"show gpon onu state gpon_olt-1/3/4", "estado"), (r"show gpon onu baseinfo gpon_olt-1/3/4", "base"),
    (r"show pon power onu-rx gpon_olt-1/3/4", "onu_rx"), (r"show pon power olt-rx gpon_olt-1/3/4", "olt_rx"),
    (r"show gpon onu detail-info gpon_onu-1/3/4:6", "detalhe_los"),
    (r"show gpon onu detail-info gpon_onu-1/3/4:\d+", "detalhe"),
    (r"show pon power attenuation gpon_onu-1/3/4:\d+", "atenuacao"),
    (r"show alarm current", "alarmes"), (r"show alarm history start-time \S+ 00:00:00", "historico"),
    (r"show card", "placas"), (r"show processor", "processador"), (r"show software", "software"),
    (r"show temperature detail 1", "temperatura"), (r"show optical-module-info gpon_olt-1/3/\d+", "sfp"),
    (r"show clock", "relogio"),
    (r"show gpon remote-onu interface eth gpon_onu-1/3/4:\d+", "eth"),
]


class OltFalsa:
    hostname = "ZTE-TESTE"

    def __init__(self):
        self.comandos = []

    def executar(self, comando, view=None, timeout=60):
        self.comandos.append(comando)
        for padrao, nome in RESPOSTAS:
            if re.fullmatch(padrao, comando):
                return fx(nome)
        raise AssertionError(f"sem fixture: {comando}")


@pytest.fixture
def ambiente(tmp_path):
    banco = db.Banco(tmp_path / "t.sqlite3")
    olt = OltConfig(id="zt", nome="ZT", host="x", usuario="u", senha="s", fabricante="zte", portas_pon=(4,))
    with banco.conexao() as c:
        c.execute("INSERT INTO olts (id, nome, portas_pon, fabricante) VALUES ('zt', 'ZT', '[4]', 'zte')")
    return banco, olt, EstadoOlt()


def test_coletar_onus(ambiente):
    banco, olt, estado = ambiente
    s = OltFalsa()
    r = zt.coletar_onus(s, olt, banco, estado)
    assert (r["onus"], r["sinais"], r["removidas"]) == (22, 20, 0)
    assert "show card" in s.comandos and estado.extras["placa"] == "1/3"  # "0/0" descobre a placa
    with banco.conexao() as c:
        o6 = c.execute("SELECT run_state, last_down_cause, distancia_m, detalhe_em FROM onus WHERE onu_id = 6").fetchone()
        n_olt = c.execute("SELECT COUNT(*) FROM sinais_olt").fetchone()[0]
    assert (o6["run_state"], o6["last_down_cause"], o6["distancia_m"]) == ("offline", "LOS", 3784)
    assert o6["detalhe_em"] is not None and n_olt == 20


def test_detalhe_grava_energia_motivo_e_historico(ambiente):
    banco, olt, _ = ambiente
    d = p.detalhe(fx("detalhe_los"))
    with banco.conexao() as c:
        c.execute("INSERT INTO onus (olt_id, porta, onu_id, last_down_cause, primeiro_visto, visto_em) "
                  "VALUES ('zt', 4, 6, 'dying-gasp', 'x', 'x')")
        # Mesma queda já vinda do histórico de alarmes (hora exata, 20 s de diferença): não repete.
        c.execute("INSERT INTO alarmes_eventos (olt_id, chave, data_olt, data_utc, data_estimada, porta, onu_id, "
                  "mensagem, codigo, acao, severidade, visto_em) VALUES ('zt', '99|alarme', '2026-09-29 13:34:32', "
                  "'2026-09-29T16:34:32Z', 0, 4, 6, 'GPON alarm link olt losi(lobi)', 'losi', 'alarme', 'critico', "
                  "'2026-09-29T16:35:00Z')")
        zt._gravar_detalhe(c, olt, 4, 6, d)
        zt._gravar_detalhe(c, olt, 4, 6, d)  # releitura não duplica
        o = c.execute("SELECT last_down_cause, last_dying_gasp, last_down, historico_olt FROM onus "
                      "WHERE onu_id = 6").fetchone()
        ev = c.execute("SELECT acao, codigo FROM alarmes_eventos WHERE chave LIKE 'detalhe|%'").fetchall()
    tab = json.loads(o["historico_olt"])
    assert len(tab) == 10 and tab[0] == {"entrou": "2026-09-29 11:07:57", "saiu": "2026-09-29 13:34:12", "causa": "LOS"}
    assert (o["last_down_cause"], o["last_dying_gasp"], o["last_down"]) == (
        "LOS", "2026-09-29 11:07:03", "2026-09-29 13:34:12")
    assert sum(e["acao"] == "alarme" for e in ev) == 9 and sum(e["acao"] == "normalizou" for e in ev) == 10
    assert {e["codigo"] for e in ev if e["acao"] == "alarme"} == {"dgi"}


def test_alarme_substitui_queda_do_detalhe(ambiente):
    banco, olt, _ = ambiente
    with banco.conexao() as c:
        zt._gravar_historico(c, "zt", 4, 6, [{"entrou": None, "saiu": datetime(2026, 9, 29, 13, 34, 12),
                                              "causa": "LOSi"}])
        a = {"id": 7, "inicio": datetime(2026, 9, 29, 13, 34, 40), "fim": None, "porta": 4, "onu_id": 6,
             "mensagem": "GPON alarm link olt losi(lobi)", "nivel": 1}
        zt._evento(c, "zt", a, False)
        chaves = [r[0] for r in c.execute("SELECT chave FROM alarmes_eventos")]
    assert chaves == ["7|alarme"]


def test_consultar_onu_le_portas_lan(ambiente):
    banco, olt, estado = ambiente
    s = OltFalsa()
    zt.consultar_onu(s, olt, banco, estado, 4, 1, eth=True)
    assert "show gpon remote-onu interface eth gpon_onu-1/3/4:1" in s.comandos  # placa do `show card`
    with banco.conexao() as c:
        o = c.execute("SELECT portas_eth, portas_eth_em FROM onus WHERE onu_id = 1").fetchone()
    assert '"velocidade_mbps": 1000' in o["portas_eth"] and o["portas_eth_em"]


def test_coletar_alarmes(ambiente):
    banco, olt, estado = ambiente
    r = zt.coletar_alarmes(OltFalsa(), olt, banco, estado)
    assert (r["ativos"], r["historico_lido"]) == (18, 19)
    r2 = zt.coletar_alarmes(OltFalsa(), olt, banco, estado)
    assert r2["eventos_novos"] == 0  # repetir não duplica
    with banco.conexao() as c:
        volta = c.execute("SELECT data_olt, data_utc FROM alarmes_eventos WHERE chave = '1526133|normalizou'").fetchone()
        sev = dict(c.execute("SELECT codigo, severidade FROM alarmes_ativos WHERE onu_id IS NOT NULL").fetchall())
    assert tuple(volta) == ("2026-11-29 13:49:17", "2026-11-29T16:49:17Z")
    assert sev == {"dgi": "maior", "losi": "critico"}


def test_coletar_sistema_e_consulta(ambiente):
    banco, olt, estado = ambiente
    zt.coletar_sistema(OltFalsa(), olt, banco, estado)
    with banco.conexao() as c:
        st = c.execute("SELECT cpu, mem_uso, temp_placa, uptime_s FROM olt_status").fetchone()
        sfp = c.execute("SELECT tx, vendor FROM pon_sfp").fetchone()
    assert (st["cpu"], st["mem_uso"], st["temp_placa"], st["uptime_s"]) == (22.0, 39.1, 80, 15782640)
    assert tuple(sfp) == (5.361, "ZTE")
    r = zt.consultar_onu(OltFalsa(), olt, banco, estado, 4, 1)
    assert r["sinal"] == {"rx_olt": -22.269, "tx": 1.72, "rx": -21.136}
