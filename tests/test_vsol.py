"""VSOL GPON: parsers e coletas contra fixtures reais anonimizadas."""

import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from coletor import db
from coletor.cdata.parsers import ErroCli
from coletor.cdata.sessao import _sem_ansi
from coletor.coletas import EstadoOlt
from coletor.config import OltConfig
from coletor.vsol import coletas as vs
from coletor.vsol import parsers as p

FIX = Path(__file__).parent / "fixtures"
BRT = timezone(timedelta(hours=-3))


def fx(nome: str) -> str:
    return (FIX / f"vsol_{nome}.txt").read_text(encoding="utf-8")


# ------------------------------------------------------------------ parsers


def test_cursor_vira_espaco():
    assert _sem_ansi("1\x1b[12C-19.13\x1b[22C-25.23") == "1" + " " * 12 + "-19.13" + " " * 22 + "-25.23"


def test_portas_eth():
    portas = p.portas_eth(fx("eth"))
    assert portas[0] == {"porta": 1, "tipo": None, "velocidade_mbps": 1000, "duplex": "full", "link": "up"}
    assert [x["link"] for x in portas] == ["up", "down", "down", "down"] and portas[3]["velocidade_mbps"] is None
    desativada = fx("eth").replace("Admin status:       enable", "Admin status:       disable", 1)
    assert p.portas_eth(desativada)[0]["link"] == "disabled"


def test_estado_e_horarios():
    est = p.estado(fx("estado"))
    assert len(est) == 41
    assert est[0] == {"porta": 7, "onu_id": 1, "admin": "enable", "omcc": "enable", "fase": "working",
                      "sn": "TEST00000001", "run_state": "online"}
    assert [o["onu_id"] for o in est if o["run_state"] == "offline"] == [16]
    hor = p.horarios(fx("horarios"))
    assert len(hor) == 41
    assert hor[16] == {"registro": None, "queda": None, "motivo": None, "online_seg": None}
    motivos = sorted({h["motivo"] for h in hor.values() if h["motivo"]})
    assert motivos == ["Onu Los", "Power Off"]
    assert p.causa_queda("Power Off") == "dying-gasp" and p.causa_queda("Onu Los") == "LOS"


def test_sinais_e_complementos():
    s = p.sinais(fx("sinais"))
    assert len(s) == 41 and s[1] == {"rx": -24.2, "rx_olt": -28.54} and s[16] == {"rx": None, "rx_olt": None}
    assert len(p.info(fx("info"))) == 51
    assert len(p.distancias(fx("distancias"))) == 51
    assert p.descricoes(fx("descricoes")) == {}  # só a descrição padrão "GPON0/1:N"
    assert p.horarios(fx("horarios_uma"))[1]["online_seg"] == 7 * 86400 + 21 * 3600 + 43 * 60 + 36
    assert p.sinais(fx("sinais_uma")) == {1: {"rx": -20.08, "rx_olt": -24.69}}
    # PON 6 da V1600G1-B: SFP sem RX por ONU.
    assert p.sinais("113            -18.93                      N/A -1\n") == {113: {"rx": -18.93, "rx_olt": None}}
    assert p.distancias(fx("distancia_uma")) == {1: 5027}


def test_equipamento():
    assert p.versao(fx("versao"))["modelo"] == "V1600G1-B"
    assert p.versao(fx("versao16"))["firmware"] == "V1.4.5R"
    assert p.cpu(fx("cpu")) == 20.0
    assert p.memoria(fx("memoria"))["uso"] == 51.0
    assert p.uptime(fx("uptime")) == 7 * 86400 + 9 * 3600 + 5 * 60 + 42
    assert p.ventilacao(fx("fan"))["temp"] == 55.1
    assert p.fontes(fx("fontes")) == [{"slot": 1, "status": "working"}, {"slot": 2, "status": "notworking"}]
    assert p.relogio(fx("hora"), fx("fuso")) == datetime(2026, 11, 29, 13, 56, 6, tzinfo=BRT)
    sfp = p.sfp_pon(fx("sfp"))
    assert (sfp["temp"], sfp["tx"], sfp["rx"]) == (45.711, 5.563, None)


def test_erro_cli():
    with pytest.raises(ErroCli):
        p.checar_erro(fx("erro"))


# ------------------------------------------------------------------ coletas

RESPOSTAS = {
    "show onu state": "estado", "show onu time-stamp": "horarios", "show pon onu all rx-power": "sinais",
    "show onu info": "info", "show onu 1-128 distance": "distancias", "show onu 1-128 desc": "descricoes",
    "show pon optical transceiver": "sfp", "show version": "versao", "show sys cpu-usage": "cpu",
    "show sys mem": "memoria", "show sys running-time": "uptime", "show fan": "fan", "show sys power": "fontes",
    "show sys timezone": "fuso", "show time": "hora",
}


class OltFalsa:
    hostname = "OLT-TESTE"

    def __init__(self, trocas: dict | None = None):
        self.comandos = []
        self.trocas = trocas or {}

    def view_pon(self, porta):
        return f"config-pon-0/{porta}"

    def executar(self, comando, view="config", timeout=60):
        self.comandos.append((comando, view))
        if comando in self.trocas:
            return self.trocas[comando]
        if comando in RESPOSTAS:
            return fx(RESPOSTAS[comando])
        for padrao, nome in ((r"show onu \d+ time-stamp", "horarios_uma"), (r"show pon onu \d+ rx-power", "sinais_uma"),
                             (r"show onu \d+ distance", "distancia_uma")):
            if re.fullmatch(padrao, comando):
                return fx(nome)
        raise AssertionError(f"sem fixture: {comando}")


@pytest.fixture
def ambiente(tmp_path):
    banco = db.Banco(tmp_path / "t.sqlite3")
    olt = OltConfig(id="vs", nome="VS", host="x", usuario="u", senha="s", fabricante="vsol", portas_pon=(7,))
    with banco.conexao() as c:
        c.execute("INSERT INTO olts (id, nome, portas_pon, fabricante) VALUES ('vs', 'VS', '[7]', 'vsol')")
    return banco, olt, EstadoOlt(fuso=BRT, desvio_s=0)


def test_coletar_onus(ambiente):
    banco, olt, estado = ambiente
    s = OltFalsa()
    r = vs.coletar_onus(s, olt, banco, estado)
    assert (r["onus"], r["removidas"]) == (41, 0)
    assert all(v == "config-pon-0/7" for _, v in s.comandos)
    with banco.conexao() as c:
        o1 = c.execute("SELECT sn, run_state, distancia_m, modelo_onu FROM onus WHERE onu_id = 1").fetchone()
        n_onu, n_olt = (c.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in ("sinais_onu", "sinais_olt"))
        ativos = [tuple(x) for x in c.execute("SELECT onu_id, codigo, data_estimada FROM alarmes_ativos")]
        quedas = dict(c.execute("SELECT codigo, COUNT(*) FROM alarmes_eventos WHERE acao = 'alarme' GROUP BY codigo")
                      .fetchall())
    assert o1["sn"] == "TEST00000001" and o1["run_state"] == "online" and o1["distancia_m"] is not None
    assert n_onu == n_olt == 40
    # ONU 16 nunca registrou: alarme ativo sem motivo e com hora estimada.
    assert ativos == [(16, "queda", 1)]
    assert set(quedas) == {"dgi", "losi"}


def test_queda_tem_hora_e_motivo_da_olt(ambiente):
    banco, olt, estado = ambiente
    vs.coletar_alarmes(OltFalsa(), olt, banco, estado)
    vs.coletar_alarmes(OltFalsa(), olt, banco, estado)  # repetir não duplica
    hor = p.horarios(fx("horarios"))
    onu, h = next((i, h) for i, h in hor.items() if h["motivo"] == "Power Off")
    with banco.conexao() as c:
        ev = c.execute("SELECT mensagem, codigo, data_olt, data_estimada FROM alarmes_eventos "
                       "WHERE onu_id = ? AND acao = 'alarme'", (onu,)).fetchall()
        o = c.execute("SELECT last_down_cause, last_dying_gasp FROM onus WHERE onu_id = ?", (onu,)).fetchone()
    assert [tuple(x) for x in ev] == [("ONU caiu (Dying gasp)", "dgi", h["queda"].strftime("%Y-%m-%d %H:%M:%S"), 0)]
    assert o["last_down_cause"] == "dying-gasp" and o["last_dying_gasp"] is not None


def test_coletar_sistema(ambiente):
    banco, olt, estado = ambiente
    vs.coletar_sistema(OltFalsa(), olt, banco, estado)
    with banco.conexao() as c:
        st = c.execute("SELECT cpu, mem_uso, temp_placa, uptime_s, fontes FROM olt_status").fetchone()
        sfp = c.execute("SELECT tx, rx FROM pon_sfp WHERE porta = 7").fetchone()
    assert (st["cpu"], st["mem_uso"], st["temp_placa"]) == (20.0, 51.0, 55.1)
    assert tuple(sfp) == (5.563, None)


def test_consultar_onu(ambiente):
    banco, olt, estado = ambiente
    vs.coletar_onus(OltFalsa(), olt, banco, estado)
    r = vs.consultar_onu(OltFalsa(), olt, banco, estado, 7, 1)
    assert r["sinal"] == {"rx": -20.08, "rx_olt": -24.69} and r["distancia_m"] == 5027
    with banco.conexao() as c:
        assert c.execute("SELECT COUNT(*) FROM alarmes_ativos").fetchone()[0] == 1
