"""Intelbras 8820i: parsers e coletas contra fixtures reais anonimizadas."""

import re
from pathlib import Path

import pytest

from coletor import alarmes as cat
from coletor import db
from coletor.cdata.parsers import ErroCli
from coletor.coletas import EstadoOlt
from coletor.config import OltConfig
from coletor.intelbras import coletas as ib
from coletor.intelbras import parsers as p

FIX = Path(__file__).parent / "fixtures"


def fx(nome: str) -> str:
    return (FIX / f"intelbras_{nome}.txt").read_text(encoding="utf-8")


# ------------------------------------------------------------------ parsers


def test_onus_status():
    lista, totais = p.onus_status(fx("onu_status"))
    assert totais == {"total": 61, "online": 56}
    assert len(lista) == 61
    o = lista[0]
    assert (o["onu_id"], o["serial"], o["run_state"]) == (1, "A0000001", "online")
    assert (o["rx_olt"], o["rx"], o["distancia_m"], o["online_seg"]) == (-33.98, -28.54, 818, 271801)
    inativas = {x["onu_id"]: x["last_down_cause"] for x in lista if x["run_state"] != "online"}
    assert inativas == {3: "LOAMI+LOFI", 13: "dying-gasp", 34: "dying-gasp", 49: "dying-gasp", 50: "LOS"}


def test_onu_status_detalhe():
    lista, totais = p.onus_status(fx("onu_status_detalhe"))
    assert totais == {"total": 61, "online": 57} and len(lista) == 61
    o = lista[0]
    assert (o["rx"], o["tx"], o["rx_olt"], o["tx_olt"]) == (-28.54, 2.07, -33.01, 5.66)
    assert (o["tensao"], o["bias"], o["temp"]) == (3.36, 17.6, 69.29)
    assert lista[2]["run_state"] == "offline" and lista[2]["tensao"] is None


def test_onu_status_uma():
    lista, totais = p.onus_status(fx("onu_status_uma"))
    assert totais is None
    assert [(x["onu_id"], x["rx"]) for x in lista] == [(13, None)]


def test_inventario_modelo_com_espaco():
    inv = p.inventario(fx("inventario"))
    assert len(inv) == 56
    assert inv[1]["vendor"] == "DACM" and inv[1]["modelo"] == "DM986-100"
    assert inv[12]["modelo"] == "ONU HR01 Compact" and inv[12]["versao_hw"] == "F670.1B"


def test_alarmes():
    r = p.alarmes(fx("alarmes"))
    assert (len(r["ativos"]), r["total_ativos"]) == (33, 33)
    assert (len(r["historico"]), r["total_historico"]) == (101, 101)
    dg = r["ativos"][1]
    assert (dg["tipo"], dg["porta"], dg["onu_id"], dg["info"]) == ("Dying Gasp", 3, 128, "DGi")
    assert p.mensagem_alarme(r["ativos"][0]) == "System images version differents"


@pytest.mark.parametrize("msg,codigo", [
    ("Dying Gasp DGi", "dgi"),
    ("Loss of Signal LOSi+LOFi+LOAMi", "losi"),
    ("Loss of Signal LOFi+LOAMi", "lofi"),
    ("Loss of Signal LOAMi", "loami"),
    ("Power Optical -30dBm", "rx_onu"),
    ("LinkDown gpon 1", "los_pon"),
    ("FAN fan 1 no detected", "ventoinha"),
    ("System memory many connections", "sistema"),
])
def test_catalogo(msg, codigo):
    assert cat.classificar(msg).codigo == codigo


def test_equipamento():
    c = p.card_stats(fx("card"))
    assert (c["cpu"], c["mem_uso"], c["uptime_s"], c["versao"]) == (41.6, 57.0, 11654628, "2.106")
    s = p.shelf(fx("shelf"))
    assert [x["temp"] for x in s["sensores"]] == [50.0, 49.5]
    assert {f["status"] for f in s["ventoinhas"]} == {"Normal"}
    portas = p.portas_pon(fx("portas"))
    assert (portas[1]["tx"], portas[1]["rx"], portas[1]["temp"]) == (-1.918, -29.014, 68.0)
    assert portas[5]["estado"] == "ausente" and portas[5]["tx"] is None
    assert p.firmware(fx("firmware")) == {"ativa": "2.106", "imagem": 2, "outra": "2.112"}
    assert p.sfp(fx("sfp"))["produto"] == "SPS4348HCPCDFHW"


def test_erro_cli():
    with pytest.raises(ErroCli):
        p.checar_erro("onu status gpon 9\n% Invalid value. Set gpon value between 1 and 8\nintelbras-olt> ")
    p.checar_erro("% ONU is not active\n")  # aviso do `onu show`, não erro


# ------------------------------------------------------------------ coletas

RESPOSTAS = [
    (r"alarm show", "alarmes"),
    (r"card stats", "card"),
    (r"shelfctrl monitor", "shelf"),
    (r"firmware show", "firmware"),
    (r"olt show port", "portas"),
    (r"sfp show gpon \d", "sfp"),
    (r"onu description show", "descricoes"),
    (r"onu status gpon 4 details", "onu_status_detalhe"),
    (r"onu inventory gpon 4", "inventario"),
]


class OltFalsa:
    hostname = "intelbras-olt"

    def __init__(self, trocas: dict | None = None):
        self.comandos = []
        self.trocas = trocas or {}

    def executar(self, comando, view=None, timeout=60):
        self.comandos.append(comando)
        if comando in self.trocas:
            return self.trocas[comando]
        for padrao, nome in RESPOSTAS:
            if re.fullmatch(padrao, comando):
                return fx(nome)
        raise AssertionError(f"sem fixture: {comando}")


@pytest.fixture
def ambiente(tmp_path):
    banco = db.Banco(tmp_path / "t.sqlite3")
    olt = OltConfig(id="ib", nome="IB", host="x", usuario="u", senha="s", fabricante="intelbras", portas_pon=(4,))
    with banco.conexao() as c:
        c.execute("INSERT INTO olts (id, nome, portas_pon, fabricante) VALUES ('ib', 'IB', '[4]', 'intelbras')")
    return banco, olt, EstadoOlt()


def test_coletar_onus(ambiente):
    banco, olt, estado = ambiente
    s = OltFalsa()
    r = ib.coletar_onus(s, olt, banco, estado)
    assert r == {"onus": 61, "removidas": 0}
    with banco.conexao() as c:
        o1 = c.execute("SELECT * FROM onus WHERE onu_id = 1").fetchone()
        o34 = c.execute("SELECT * FROM onus WHERE onu_id = 34").fetchone()
        n_olt = c.execute("SELECT COUNT(*) FROM sinais_olt").fetchone()[0]
        sg = c.execute("SELECT rx, tx, tensao, bias, temp FROM sinais_onu WHERE onu_id = 1").fetchone()
        resumo = c.execute("SELECT total, online FROM pon_resumo").fetchone()
    assert (o1["sn"], o1["modelo_onu"], o1["distancia_m"]) == ("DACMA0000001", "DM986-100", 818)
    assert tuple(sg) == (-28.54, 2.07, 3.36, 17.6, 69.29)
    # Inativa nunca vista ativa: sem vendor.
    assert (o34["sn"], o34["run_state"], o34["last_down_cause"]) == ("A0000022", "offline", "dying-gasp")
    assert n_olt == 57
    assert tuple(resumo) == (61, 57)


def test_onu_volta_guarda_motivo(ambiente):
    banco, olt, estado = ambiente
    ib.coletar_onus(OltFalsa(), olt, banco, estado)
    # ONU 34 volta (linha no formato sem "details", que o parser também aceita).
    online = re.sub(r"^34 .*$", "34  A0000022  Active      OK            -20.00 dBm  -19.00 dBm  0.5"
                    "                              0:0:5:0          yes    ", fx("onu_status_detalhe"), flags=re.M)
    ib.coletar_onus(OltFalsa({"onu status gpon 4 details": online}), olt, banco, estado)
    with banco.conexao() as c:
        o34 = c.execute("SELECT sn, run_state, last_down_cause, online_seg FROM onus WHERE onu_id = 34").fetchone()
    # Fixture de inventário não tem a ONU 34: serial segue curto; motivo mantido.
    assert tuple(o34) == ("A0000022", "online", "dying-gasp", 300)


def test_coletar_alarmes_normaliza(ambiente):
    banco, olt, estado = ambiente
    r = ib.coletar_alarmes(OltFalsa(), olt, banco, estado)
    assert (r["ativos"], r["historico_lido"]) == (33, 101)
    assert r["eventos_novos"] == 134
    # Some um alarme ativo: vira "normalizou".
    sem_um = "\n".join(l for l in fx("alarmes").splitlines() if not l.strip().startswith("6889 "))
    r2 = ib.coletar_alarmes(OltFalsa({"alarm show": sem_um}), olt, banco, estado)
    assert (r2["ativos"], r2["eventos_novos"], r2["normalizados"]) == (32, 0, 1)
    with banco.conexao() as c:
        ev = c.execute("SELECT codigo, porta, onu_id, data_utc FROM alarmes_eventos WHERE chave LIKE '%|6889|%' "
                       "AND acao = 'alarme'").fetchone()
    assert tuple(ev) == ("dgi", 3, 128, "2026-08-12T14:13:43Z")


def test_coletar_sistema(ambiente):
    banco, olt, estado = ambiente
    s = OltFalsa()
    ib.coletar_sistema(s, olt, banco, estado)
    ib.coletar_sistema(s, olt, banco, estado)
    assert s.comandos.count("sfp show gpon 4") == 1  # cache de 6 h
    with banco.conexao() as c:
        st = c.execute("SELECT cpu, mem_uso, temp_placa, uptime_s FROM olt_status").fetchone()
        sfp = c.execute("SELECT tx, rx, produto FROM pon_sfp WHERE porta = 4").fetchone()
    assert tuple(st) == (41.6, 57.0, 50.0, 11654628)
    assert tuple(sfp) == (5.658, -35.229, "SPS4348HCPCDFHW")
