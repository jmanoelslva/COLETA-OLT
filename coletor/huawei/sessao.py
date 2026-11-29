"""Sessão SSH com a Huawei (estrutura da C-DATA; modo `config-if-gpon-F/S`). NÃO validado em OLT real."""

from __future__ import annotations

from ..cdata.sessao import VIEW_CONFIG, VIEW_GPON, ErroSessao, SessaoCData
from . import parsers as p


class SessaoHuawei(SessaoCData):
    CONFIRMA_OPCIONAIS = True
    checar_erro = staticmethod(p.checar_erro)


__all__ = ["SessaoHuawei", "ErroSessao", "VIEW_CONFIG", "VIEW_GPON"]
