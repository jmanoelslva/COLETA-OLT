"""Huawei MA5600T/MA5800 contra uma OLT fictícia (formato documentado; sem OLT real para validar)."""

import re
from pathlib import Path

import pytest

from coletor import db
from coletor.cdata.parsers import ErroCli
from coletor.coletas import EstadoOlt
from coletor.config import OltConfig
from coletor.huawei import coletas as hw
from coletor.huawei import parsers as p

FIX = Path(__file__).parent / "fixtures"


def fx(nome: str) -> str:
    return (FIX / f"huawei_{nome}.txt").read_text(encoding="utf-8")


def test_resumo():
    onts, totais = p.resumo(fx("resumo"))
    assert totais == {"total": 3, "online": 2} and len(onts) == 3
    o = onts[0]
    assert (o["sn"], o["modelo"], o["distancia_m"], o["rx"], o["causa"]) == (
        "HWTCA1B2C3D4", "HG8245H", 1520, -19.55, "dying-gasp")
    assert (onts[2]["run_state"], onts[2]["causa"], onts[2]["rx"]) == ("offline", "LOSi/LOBi", None)


def test_optico_versao_erro():
    sg = p.optico(fx("optico"))
    assert sg[0] == {"rx": -19.55, "tx": 2.33, "rx_olt": -21.42, "temp": 45.0, "tensao": 3.24, "bias": 12.0}
    v = p.versao(fx("versao"))
    assert (v["firmware"], v["modelo"], v["uptime_s"]) == ("MA5800V100R018C00", "MA5800-X7", 871384)
    with pytest.raises(ErroCli):
        p.checar_erro(fx("erro"))


class OltFalsa:
    hostname = "MA5800-TESTE"

    def executar(self, comando, view=None, timeout=60):
        for padrao, nome in ((r"display ont info summary 0/1/0", "resumo"), (r"display ont optical-info 0 all", "optico"),
                             (r"display version", "versao")):
            if re.fullmatch(padrao, comando):
                return fx(nome)
        raise AssertionError(f"sem fixture: {comando}")


@pytest.fixture
def ambiente(tmp_path):
    banco = db.Banco(tmp_path / "t.sqlite3")
    olt = OltConfig(id="hw", nome="HW", host="x", usuario="u", senha="s", fabricante="huawei", frame_slot="0/1",
                    portas_pon=(0,))
    with banco.conexao() as c:
        c.execute("INSERT INTO olts (id, nome, portas_pon, fabricante) VALUES ('hw', 'HW', '[0]', 'huawei')")
    return banco, olt, EstadoOlt()


def test_coletas(ambiente):
    banco, olt, estado = ambiente
    r = hw.coletar_onus(OltFalsa(), olt, banco, estado)
    assert (r["onus"], r["sinais"], r["removidas"]) == (3, 2, 0)
    hw.coletar_sistema(OltFalsa(), olt, banco, estado)
    with banco.conexao() as c:
        o2 = c.execute("SELECT sn, run_state, last_down_cause, descricao FROM onus WHERE onu_id = 2").fetchone()
        ativos = [tuple(x) for x in c.execute("SELECT onu_id, codigo FROM alarmes_ativos")]
        quedas = dict(c.execute("SELECT codigo, COUNT(*) FROM alarmes_eventos WHERE acao = 'alarme' GROUP BY 1"))
        st = c.execute("SELECT uptime_s FROM olt_status").fetchone()[0]
    assert tuple(o2) == ("HWTCA1B2C3D6", "offline", "LOS", "CLIENTE-003")
    assert ativos == [(2, "losi")]
    assert quedas == {"dgi": 1, "losi": 1}
    assert st == 871384
