"""Coleta de ONUs da C-DATA contra uma OLT falsa: porta sem ONU não derruba o ciclo."""

from pathlib import Path

import pytest

from coletor import coletas, db
from coletor.cdata import parsers as p
from coletor.config import OltConfig

FIX = Path(__file__).parent / "fixtures"
SEM_ONT = "show ont info 2 all\nError: There is no ONT avaliable.\nOLT-TESTE(config-interface-gpon-0/0)# "


class OltFalsa:
    def __init__(self):
        self.comandos = []

    def executar(self, comando, view=None, timeout=60):
        self.comandos.append(comando)
        if comando == "show ont info 1 all":
            return (FIX / "v3_ont_info_todas.txt").read_text(encoding="utf-8")
        if comando == "show ont optical-info 1 all":
            return (FIX / "v3_optical_todas.txt").read_text(encoding="utf-8")
        if comando.startswith("show ont info 1 "):
            return (FIX / "v3_ont_info_online.txt").read_text(encoding="utf-8")
        p.checar_erro(SEM_ONT)  # porta 2 vazia: a OLT responde erro


@pytest.fixture
def ambiente(tmp_path):
    banco = db.Banco(tmp_path / "t.sqlite3")
    olt = OltConfig(id="cd", nome="CD", host="x", usuario="u", senha="s", portas_pon=(1, 2))
    with banco.conexao() as c:
        c.execute("INSERT INTO olts (id, nome, portas_pon) VALUES ('cd', 'CD', '[1, 2]')")
    return banco, olt, coletas.EstadoOlt()


def test_porta_sem_ont(ambiente):
    banco, olt, estado = ambiente
    s = OltFalsa()
    assert coletas.coletar_onus(s, olt, banco, estado) == {"onus": 34, "removidas": 0}
    assert "show ont optical-info 2 all" not in s.comandos
    with banco.conexao() as c:
        r = c.execute("SELECT total, online FROM pon_resumo WHERE olt_id = 'cd' AND porta = 2").fetchone()
    assert (r["total"], r["online"]) == (0, 0)


def test_onu_que_sumiu_da_olt_sai_do_banco(ambiente):
    banco, olt, estado = ambiente
    with banco.conexao() as c:
        for porta, onu in ((1, 120), (2, 5)):  # nenhuma das duas está na lista da OLT
            c.execute("INSERT INTO onus (olt_id, porta, onu_id, primeiro_visto, visto_em) "
                      "VALUES ('cd', ?, ?, 'x', 'x')", (porta, onu))
            c.execute("INSERT INTO sinais_onu (olt_id, porta, onu_id, coletado_em, rx) VALUES ('cd', ?, ?, 'x', -20)",
                      (porta, onu))
    r = coletas.coletar_onus(OltFalsa(), olt, banco, estado)
    assert r["removidas"] == 2
    with banco.conexao() as c:
        assert c.execute("SELECT COUNT(*) FROM onus WHERE (porta, onu_id) IN (VALUES (1, 120), (2, 5))").fetchone()[0] == 0
        assert c.execute("SELECT COUNT(*) FROM sinais_onu WHERE (porta, onu_id) IN (VALUES (1, 120), (2, 5))").fetchone()[0] == 0
        assert c.execute("SELECT COUNT(*) FROM onus WHERE porta = 1").fetchone()[0] == 34


def test_lista_incompleta_nao_apaga(ambiente):
    banco, olt, estado = ambiente

    class Cortada(OltFalsa):
        def executar(self, comando, view=None, timeout=60):
            saida = super().executar(comando, view, timeout)
            if comando == "show ont info 1 all":  # perde uma linha: não bate com o rodapé
                linhas = saida.splitlines()
                i = next(i for i, l in enumerate(linhas) if p._LINHA_ONT.match(l))
                return "\n".join(linhas[:i] + linhas[i + 1:])
            return saida

    with banco.conexao() as c:
        c.execute("INSERT INTO onus (olt_id, porta, onu_id, primeiro_visto, visto_em) VALUES ('cd', 1, 120, 'x', 'x')")
    assert coletas.coletar_onus(Cortada(), olt, banco, estado)["removidas"] == 0
    with banco.conexao() as c:
        assert c.execute("SELECT COUNT(*) FROM onus WHERE onu_id = 120").fetchone()[0] == 1


def test_rx_olt_desligado_na_cdata(tmp_path):
    from coletor import agendador as ag
    from coletor.config import Settings
    from coletor.drivers import DRIVERS

    assert not DRIVERS["cdata"].coleta_rx_olt and DRIVERS["datacom"].coleta_rx_olt
    b = db.Banco(tmp_path / "t.sqlite3")
    olt = OltConfig(id="cd", nome="CD", host="x", usuario="u", senha="s", portas_pon=(1,))
    s = Settings(dados=tmp_path, arquivo_olts=tmp_path / "x.toml", api_token="", cors_origens=())
    c = ag.ColetorOlt(olt, b, s, coletas.EstadoOlt())
    assert "rx_olt" not in c._vencimentos()
    a = ag.Agendador([], b, s)
    a.coletores["cd"] = c
    with pytest.raises(ValueError):
        a.forcar("cd", "rx_olt")


def test_portas_eth_online_le_offline_mantem(ambiente):
    banco, olt, estado = ambiente
    with banco.conexao() as c:
        c.execute("INSERT INTO onus (olt_id, porta, onu_id, run_state, primeiro_visto, visto_em) "
                  "VALUES ('cd', 1, 45, 'online', 'x', 'x')")

    class Eth:
        def executar(self, comando, view=None, timeout=60):
            assert comando == "show ont port state 1 45 eth all"
            return (FIX / "eth_v3.txt").read_text(encoding="utf-8")

    r = coletas.ler_portas_eth(Eth(), olt, banco, estado, 1, 45)
    assert r["lida"] and r["portas_eth"][0]["link"] == "up" and r["portas_eth_em"]
    with banco.conexao() as c:
        c.execute("UPDATE onus SET run_state = 'offline' WHERE onu_id = 45")
    # Offline: não vai à OLT e devolve a última leitura.
    r2 = coletas.ler_portas_eth(None, olt, banco, estado, 1, 45)
    assert not r2["lida"] and r2["portas_eth"] == r["portas_eth"]
    with pytest.raises(p.OnuAusente):
        coletas.ler_portas_eth(None, olt, banco, estado, 1, 99)
