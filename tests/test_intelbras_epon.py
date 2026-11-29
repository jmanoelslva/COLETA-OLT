"""Intelbras 4840E (EPON): parsers e coletas contra fixtures reais anonimizadas."""

import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from coletor import db
from coletor.cdata.parsers import ErroCli
from coletor.coletas import EstadoOlt
from coletor.config import OltConfig
from coletor.intelbras_epon import coletas as ep
from coletor.intelbras_epon import parsers as p

FIX = Path(__file__).parent / "fixtures"
BRT = timezone(timedelta(hours=-3))


def fx(nome: str) -> str:
    return (FIX / f"epon_{nome}.txt").read_text(encoding="utf-8")


# ------------------------------------------------------------------ parsers


def test_onus_status():
    lista, totais = p.onus_status(fx("onu_status"))
    assert totais == {"total": 189, "online": 179}
    assert len(lista) == 189  # inclui 2 ONUs com a coluna Software vazia
    o = lista[0]
    assert (o["porta"], o["onu_id"], o["sn"], o["distancia_m"]) == (1, 1, "020000000001", 2689)
    assert o["registro_local"] == datetime(2026, 11, 25, 12, 13, 28)
    fora = [x for x in lista if x["run_state"] == "offline"]
    assert len(fora) == 10 and fora[0]["distancia_m"] is None


def test_optico():
    todos = p.optico(fx("optico"))
    assert len(todos) == 179
    assert todos[(1, 1)] == {"temp": 27.78, "tensao": 3.34, "bias": 12.3, "tx": 1.8, "rx": -22.2}
    assert len(p.optico(fx("optico_pon"))) == 47


def test_equipamento():
    assert p.versao(fx("versao"))["firmware"] == "OLT-04P V100R001B01D001P007SP6"
    assert p.sistema(fx("sistema"))["uptime_s"] == 3 * 86400 + 23 * 3600 + 37 * 60 + 49
    assert p.cpu(fx("cpu")) == 51.0
    assert p.memoria(fx("memoria")) == {"total_mb": 512.0, "livre_mb": 181.0, "uso": 64.6}
    assert p.relogio(fx("clock")) == datetime(2026, 11, 29, 13, 4, 20, tzinfo=BRT)
    assert p.relogio(fx("clock_errado")).utcoffset() == timedelta(hours=8)  # "CCT 08:00"
    sfp = p.sfp_pon(fx("opm_pon"))
    assert (sfp["temp"], sfp["tensao"], sfp["bias"], sfp["tx"], sfp["rx"]) == (46.0, 3.27, 5.63, 4.1, -24.6)


def test_erro_cli():
    with pytest.raises(ErroCli):
        p.checar_erro(fx("erro"))


def test_utc_desconta_desvio():
    e = EstadoOlt(fuso=BRT, desvio_s=-3600)  # OLT 1 h atrasada
    assert ep._utc(datetime(2026, 11, 29, 12, 0, 0), e) == datetime(2026, 11, 29, 16, 0, 0, tzinfo=timezone.utc)


# ------------------------------------------------------------------ coletas

RESPOSTAS = [
    (r"show onu-status", "onu_status"),
    (r"show onu-optical-info", "optico"),
    (r"show onu-optical-info pon \d", "optico_pon"),
    (r"show clock", "clock"),
    (r"show version", "versao"),
    (r"show system", "sistema"),
    (r"show cpu-utilization", "cpu"),
    (r"show memory", "memoria"),
    (r"show opm diagnosis", "opm_pon"),
]


class OltFalsa:
    hostname = "OLT_TESTE"

    def __init__(self, trocas: dict | None = None):
        self.comandos = []
        self.trocas = trocas or {}

    def view_pon(self, porta):
        return f"config-if-pon-0/{porta}"

    def executar(self, comando, view="config", timeout=60):
        self.comandos.append((comando, view))
        if comando in self.trocas:
            return self.trocas[comando]
        for padrao, nome in RESPOSTAS:
            if re.fullmatch(padrao, comando):
                return fx(nome)
        raise AssertionError(f"sem fixture: {comando}")


@pytest.fixture
def ambiente(tmp_path):
    banco = db.Banco(tmp_path / "t.sqlite3")
    olt = OltConfig(id="ep", nome="EP", host="x", usuario="u", senha="s", fabricante="intelbras_epon",
                    portas_pon=(1, 2, 3, 4))
    with banco.conexao() as c:
        c.execute("INSERT INTO olts (id, nome, portas_pon, fabricante) VALUES ('ep', 'EP', '[1,2,3,4]', 'intelbras_epon')")
    return banco, olt, EstadoOlt(fuso=BRT, desvio_s=0)


LINHA_UP = "0/1/1  02:00:00:00:00:01 2689   26/11/25 12:13:28 other V2.1.2           Up"
LINHA_DOWN = "0/1/1  02:00:00:00:00:01 -      -                 other -                Down"


def test_coletar_onus(ambiente):
    banco, olt, estado = ambiente
    r = ep.coletar_onus(OltFalsa(), olt, banco, estado)
    assert (r["onus"], r["sinais"], r["quedas"], r["removidas"]) == (189, 179, 0, 0)
    with banco.conexao() as c:
        o = c.execute("SELECT sn, distancia_m, last_up, versao_onu FROM onus WHERE porta = 1 AND onu_id = 1").fetchone()
        ativos = c.execute("SELECT COUNT(*) FROM alarmes_ativos").fetchone()[0]
        resumo = [tuple(x) for x in c.execute("SELECT porta, total, online FROM pon_resumo ORDER BY porta")]
    assert tuple(o) == ("020000000001", 2689, "2026-11-25 12:13:28", "V2.1.2")
    assert ativos == 10
    assert resumo == [(1, 48, 47), (2, 13, 11), (3, 64, 58), (4, 64, 63)]


def test_queda_e_volta(ambiente):
    banco, olt, estado = ambiente
    ep.coletar_onus(OltFalsa(), olt, banco, estado)
    caiu = fx("onu_status").replace(LINHA_UP, LINHA_DOWN)
    r = ep.coletar_onus(OltFalsa({"show onu-status": caiu}), olt, banco, estado)
    assert r["quedas"] == 1
    voltou = fx("onu_status").replace(LINHA_UP, LINHA_UP.replace("26/11/25 12:13:28", "26/11/29 10:00:00"))
    r = ep.coletar_onus(OltFalsa({"show onu-status": voltou}), olt, banco, estado)
    assert r["voltas"] == 1
    with banco.conexao() as c:
        ev = [tuple(x) for x in c.execute(
            "SELECT mensagem, acao, data_estimada FROM alarmes_eventos WHERE porta = 1 AND onu_id = 1 ORDER BY id")]
        volta = c.execute("SELECT data_utc FROM alarmes_eventos WHERE acao = 'normalizou'").fetchone()[0]
    assert ev == [("ONU caiu", "alarme", 1), ("ONU voltou", "normalizou", 0)]
    assert volta == "2026-11-29T13:00:00Z"


def test_consultar_onu_nao_apaga_outros_ativos(ambiente):
    banco, olt, estado = ambiente
    ep.coletar_onus(OltFalsa(), olt, banco, estado)
    uma = "ONU    Mac Address       Dis(m) RegisterTime      Type  Software         \nState\n" + LINHA_UP + \
          "\nTotal onu entries: 1 .\nonu online : 1 .\n"
    r = ep.consultar_onu(OltFalsa({"show onu-status 0/1/1": uma}), olt, banco, estado, 1, 1)
    assert r["sinal"]["rx"] == -22.2
    with banco.conexao() as c:
        assert c.execute("SELECT COUNT(*) FROM alarmes_ativos").fetchone()[0] == 10


def test_coletar_sistema(ambiente):
    banco, olt, estado = ambiente
    s = OltFalsa()
    ep.coletar_sistema(s, olt, banco, estado)
    assert ("show opm diagnosis", "config-if-pon-0/3") in s.comandos
    with banco.conexao() as c:
        st = c.execute("SELECT cpu, mem_uso, uptime_s, desvio_relogio_s FROM olt_status").fetchone()
        sfp = c.execute("SELECT COUNT(*), MAX(tx) FROM pon_sfp").fetchone()
    assert (st["cpu"], st["mem_uso"], st["uptime_s"]) == (51.0, 64.6, 344269)
    assert st["desvio_relogio_s"] is not None
    assert tuple(sfp) == (4, 4.1)
