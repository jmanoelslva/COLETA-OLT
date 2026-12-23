"""Correções da revisão: prompt escondido, leitura zerada, troca de ONU e queda em massa sem motivo."""

import importlib
import time

import pytest

from coletor import analise, coletas, db
from coletor.cdata import parsers as p
from coletor.cdata import sessao as ses
from coletor.config import OltConfig
from coletor.zte import coletas as zt

OLT = OltConfig(id="o", nome="O", host="x", usuario="u", senha="s", portas_pon=(1,))


class Canal:
    """Entrega cada bloco no instante marcado (s após o envio do comando)."""
    closed = False

    def __init__(self, blocos, pendente=b""):
        self.blocos, self.pendente, self.t0, self.enviados = list(blocos), pendente, None, []

    def recv_ready(self):
        return bool(self.pendente) or (self.t0 is not None and bool(self.blocos)
                                       and time.monotonic() - self.t0 >= self.blocos[0][0])

    def recv(self, _):
        if self.pendente:
            d, self.pendente = self.pendente, b""
            return d
        return self.blocos.pop(0)[1]

    def send(self, texto):
        self.enviados.append(texto)
        self.t0 = time.monotonic()


def _sessao(tmp_path, canal, host="OLT-A"):
    s = ses.SessaoCData(OLT, tmp_path / "kh")
    s._canal, s.hostname = canal, host
    return s


MSG = b"\r\n1000501 2026-12-23 09:16:00  Info  PON 0/0/3 ONU: 68 ONU-SN(TEST00000001) The ONT online\r\n"


def test_mensagem_depois_do_prompt(tmp_path):
    s = _sessao(tmp_path, Canal([(0, b"show cpu\r\nUtilization : 10%\r\nOLT-A(config)# " + MSG)]))
    saida = s._enviar("show cpu", 8)
    assert "10%" in saida and "ONT online" not in saida and s._view == "config"


def test_comando_lento_com_mensagem_espera_o_prompt(tmp_path):
    # Eco com prompt + mensagem e 3,5 s de silêncio: a saída ainda não chegou.
    s = _sessao(tmp_path, Canal([(0, b"OLT-A(config)# show cpu\r\n" + MSG),
                                 (3.6, b"Utilization : 10%\r\nOLT-A(config)# ")]))
    assert "10%" in s._enviar("show cpu", 8)


def test_pendente_nao_vira_resposta(tmp_path):
    s = _sessao(tmp_path, Canal([(0.8, b"show cpu\r\nUtilization : 10%\r\nOLT-A(config)# ")],
                                pendente=MSG + b"OLT-A(config)# "))
    assert "10%" in s._enviar("show cpu", 5)


def test_login_sem_hostname_conhecido():
    texto = "Welcome\n#####\nOLT-LS> \n   User x-telnet log in.\n"
    assert ses.cortar_no_prompt(texto, None).endswith("OLT-LS>")
    assert ses.cortar_no_prompt("Welcome\n#####\n", None) is None


def test_leitura_zerada_vira_sem_leitura():
    linhas = "0/0 1  1   0.00  0.00  -30.00  0.00  0.00\n0/0 1  2   3.22  2.20  -18.23  19.80  62.49\n"
    a, b = p.optical_todas(linhas)
    assert a["rx"] is None and a["temp"] is None and b["rx"] == -18.23


def test_queda_em_massa_sem_motivo():
    onus = [{"porta": 1, "onu_id": i, "sn": str(i), "run_state": "offline", "last_down_cause": None} for i in range(10)]
    onus = [{**o, **analise.avaliar_onu(o, db.PARAMETROS_PADRAO)} for o in onus]

    def cats(cod):
        q = [{"porta": 1, "onu_id": i, "codigo": cod} for i in range(5)]
        return [i["categoria"] for i in analise.diagnosticar_olt(onus, [], q, None, db.PARAMETROS_PADRAO, [])]

    assert (cats("queda"), cats("dgi"), cats("losi")) == (["queda_massa"], ["queda_energia"], ["queda_fibra"])


@pytest.fixture
def banco(tmp_path):
    b = db.Banco(tmp_path / "t.sqlite3")
    with b.conexao() as c:
        c.execute("INSERT INTO olts (id, nome, portas_pon) VALUES ('o', 'O', '[1]')")
    return b


def test_onu_trocada_nao_herda_sinal(tmp_path, monkeypatch, banco):
    from datetime import timedelta
    monkeypatch.setenv("COLETOR_DADOS", str(tmp_path))
    monkeypatch.setenv("COLETOR_AUTH", "")
    api = importlib.reload(importlib.import_module("coletor.api"))
    monkeypatch.setattr(api, "banco", banco)
    agora = db.agora_utc()
    h = lambda n: db.iso(agora - timedelta(hours=n))  # noqa: E731
    with banco.conexao() as c:
        c.execute("INSERT INTO onus (olt_id, porta, onu_id, sn, run_state, primeiro_visto, visto_em, sn_desde) "
                  "VALUES ('o', 1, 1, 'VELHA', 'online', ?, ?, ?)", (h(50), h(0), h(50)))
        c.executemany("INSERT INTO sinais_onu (olt_id, porta, onu_id, coletado_em, rx) VALUES ('o', 1, 1, ?, ?)",
                      [(h(5), -15.0), (h(4), -15.0)])
    assert api.detalhe_onu("o", 1, 1)["rx_media_7d"] == -15.0
    d = dict.fromkeys(("descricao", "control_flag", "run_state", "config_state", "match_state", "last_down_cause",
                       "distancia_m", "last_up", "last_down", "last_dying_gasp", "online_seg", "line_profile",
                       "service_profile"))
    coletas._gravar_detalhe(banco, OLT, {**d, "sn": "NOVA", "porta": 1, "onu_id": 1})
    o = api.detalhe_onu("o", 1, 1)
    assert (o["sn"], o["rx"], o["rx_media_7d"]) == ("NOVA", None, None)
    assert api.sinais_onu("o", 1, 1, 72)["onu"] == []


def test_zte_troca_apaga_nome_e_sem_serial_mantem(banco):
    linha = [{"onu_id": 1, "run_state": "online", "fase": "working", "last_down_cause": None}]

    def gravar(sn):
        with banco.conexao() as c:
            zt._gravar_onus(c, OLT, 1, linha, {1: {"sn": sn, "modelo": None}} if sn else {}, "2026-12-23T10:00:00Z")
            return dict(c.execute("SELECT sn, descricao, sn_desde FROM onus").fetchone())

    gravar("A")
    with banco.conexao() as c:
        c.execute("UPDATE onus SET descricao = 'Maria', sn_desde = '2026-01-01T00:00:00Z'")
    assert gravar(None) == {"sn": "A", "descricao": "Maria", "sn_desde": "2026-01-01T00:00:00Z"}
    assert gravar("B") == {"sn": "B", "descricao": None, "sn_desde": "2026-12-23T10:00:00Z"}
