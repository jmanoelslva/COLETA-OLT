"""Sessão Telnet com a Intelbras 8820i: login no próprio Telnet, sem views nem paginação.

Telnet e não SSH: o SSH desta OLT (OpenSSH 7.3) é lento. Uma sessão só por
OLT — muitas conexões disparam o alarme "System memory / many connections".
"""

from __future__ import annotations

import logging
import time

from ..cdata.sessao import _PEDE_LOGIN, _PEDE_SENHA, ErroSessao, SessaoCData
from ..telnet import CanalTelnet
from . import parsers as p

log = logging.getLogger(__name__)


class SessaoIntelbras(SessaoCData):
    def conectar(self) -> None:
        self.fechar()
        try:
            self._canal = CanalTelnet(self.olt.host, self.olt.porta_ssh, timeout=15)  # type: ignore[assignment]
        except OSError as e:
            raise ErroSessao(f"Telnet {self.olt.host}:{self.olt.porta_ssh}: {e}") from e
        saida = self._ler_ate_prompt(30)
        if _PEDE_LOGIN.search(saida):
            saida = self._enviar(self.olt.usuario, 30)
        if _PEDE_SENHA.search(saida):
            saida = self._enviar(self.olt.senha, 60)
        if _PEDE_LOGIN.search(saida) or not self._view_do_prompt(saida):
            self.fechar()
            raise ErroSessao("login na CLI falhou (usuário/senha ou prompt não apareceu)")
        self.ultimo_uso = time.monotonic()
        log.info("[%s] sessão Telnet aberta (%s)", self.olt.id, self.hostname)

    def fechar(self) -> None:
        if self._canal is not None:
            try:
                self._canal.send("logout\n")
            except Exception:  # noqa: BLE001
                pass
            self._canal.close()
        super().fechar()

    def executar(self, comando: str, view: str | None = None, timeout: float = 180) -> str:
        with self._lock:
            if not self.conectada:
                self.conectar()
            saida = self._enviar(comando, timeout)
            self.ultimo_uso = time.monotonic()
        p.checar_erro(saida)
        return saida


__all__ = ["SessaoIntelbras", "ErroSessao"]
