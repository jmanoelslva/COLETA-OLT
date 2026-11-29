"""Sessão Telnet com a ZTE C610 (Titan): login cai direto no `#`; sem paginação e sem quebra de linha."""

from __future__ import annotations

from ..intelbras.sessao import ErroSessao, SessaoIntelbras
from . import parsers as p


class SessaoZte(SessaoIntelbras):
    checar_erro = staticmethod(p.checar_erro)

    def conectar(self) -> None:
        super().conectar()
        # Linhas de 80 colunas quebram os alarmes no meio.
        self._enviar("terminal length 0", 60)
        self._enviar("terminal width 512", 60)


__all__ = ["SessaoZte", "ErroSessao"]
