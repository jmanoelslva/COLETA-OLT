from coletor import agendador, coletas, db
from coletor.cdata.sessao import ErroSessao, SessaoEncerrada
from coletor.config import OltConfig, Settings

import pytest


def _coletor(tmp_path):
    banco = db.Banco(tmp_path / "t.sqlite3")
    olt = OltConfig(id="cd", nome="CD", host="x", usuario="u", senha="s", portas_pon=(1,))
    with banco.conexao() as c:
        c.execute("INSERT INTO olts (id, nome, portas_pon) VALUES ('cd', 'CD', '[1]')")
    return agendador.ColetorOlt(olt, banco, Settings(tmp_path, tmp_path / "olts.toml", "", ()), coletas.EstadoOlt())


def test_sessao_encerrada_refaz_uma_vez(tmp_path):
    col, chamadas = _coletor(tmp_path), []

    def rotina(*_):
        chamadas.append(1)
        if len(chamadas) == 1:
            raise SessaoEncerrada("OLT encerrou a sessão")
        return {"ok": 1}

    assert col._rodar("sistema", rotina, {}, "agendada") == {"ok": 1}
    assert len(chamadas) == 2


def test_timeout_nao_refaz(tmp_path):
    col, chamadas = _coletor(tmp_path), []

    def rotina(*_):
        chamadas.append(1)
        raise ErroSessao("timeout de 180s esperando o prompt")

    with pytest.raises(ErroSessao):
        col._rodar("sistema", rotina, {}, "agendada")
    assert len(chamadas) == 1
