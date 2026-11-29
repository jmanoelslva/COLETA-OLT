"""Sessão Telnet com a Intelbras 4840E (EPON): modos `>` → `#` → `(config)#` → `(config-if-pon-0/N)#`."""

from __future__ import annotations

import re
import time

from ..cdata.sessao import _PEDE_SENHA, ErroSessao
from ..intelbras.sessao import SessaoIntelbras
from . import parsers as p

_PROMPT = re.compile(r"^(\S+?)(?:\(([^)]*)\))?([>#])$")


class SessaoIntelbrasEpon(SessaoIntelbras):
    # Modo da PON (prefixo do prompt) e comando para entrar nele.
    MODO_PON = "config-if-pon-"
    CMD_PON = "interface pon"
    # Desliga a paginação ao entrar no modo `#` (None: a OLT não pagina).
    CMD_SEM_PAGINACAO: str | None = None
    checar_erro = staticmethod(p.checar_erro)

    def view_pon(self, porta: int) -> str:
        return f"{self.MODO_PON}0/{porta}"

    def _view_do_prompt(self, saida: str) -> str:
        linhas = [x for x in saida.splitlines() if x.strip()]
        m = _PROMPT.match(linhas[-1].strip()) if linhas else None
        if not m:
            return ""
        self.hostname = m[1]
        if m[3] == ">":
            self._view = "user"
        elif not m[2]:
            self._view = "enable"
        else:
            self._view = m[2]  # "config", "config-if-pon-0/1", "onu-0/1/1"
        return self._view

    def _ir_para(self, view: str) -> None:
        for _ in range(7):
            if self._view == "enable" and self.CMD_SEM_PAGINACAO and not self._sem_paginacao:
                self._sem_paginacao = True
                self._enviar(self.CMD_SEM_PAGINACAO, 60)
                continue
            if self._view == view:
                return
            if self._view == "user":
                saida = self._enviar("enable", 60)
                if _PEDE_SENHA.search(saida.rstrip()):
                    self._enviar(self.olt.senha_enable or self.olt.senha, 60)
            elif self._view == "enable":
                self._enviar("configure terminal", 60)
            elif self._view != "config":
                self._enviar("exit", 60)
            elif view.startswith(self.MODO_PON):
                self._enviar(f"{self.CMD_PON} {view.removeprefix(self.MODO_PON)}", 60)
            else:
                break
        if self._view != view:
            raise ErroSessao(f"não consegui chegar no modo {view} (estou em {self._view!r})")

    def executar(self, comando: str, view: str | None = "config", timeout: float = 180) -> str:
        """`view`: "config" (padrão) ou `view_pon(N)`."""
        with self._lock:
            if not self.conectada:
                self.conectar()
            self._ir_para(view or "config")
            saida = self._enviar(comando, timeout)
            self.ultimo_uso = time.monotonic()
        self.checar_erro(saida)
        return saida


__all__ = ["SessaoIntelbrasEpon", "ErroSessao"]
