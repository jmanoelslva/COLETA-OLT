"""Sessão Telnet com a VSOL. Exige `alarm all print disable` na OLT (alarme na tela atrasa o prompt)."""

from __future__ import annotations

from ..intelbras_epon.sessao import ErroSessao, SessaoIntelbrasEpon
from . import parsers as p


class SessaoVsol(SessaoIntelbrasEpon):
    MODO_PON = "config-pon-"
    CMD_PON = "interface gpon"
    CMD_SEM_PAGINACAO = "terminal length 0"
    checar_erro = staticmethod(p.checar_erro)


__all__ = ["SessaoVsol", "ErroSessao"]
