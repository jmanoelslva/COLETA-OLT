"""Telnet mínimo com a interface do canal paramiko (recv_ready/recv/send/closed).

telnetlib saiu do Python 3.13. Recusa todas as opções; aceita só ECHO e SGA
do servidor, o suficiente para um shell de linha como o da Intelbras 8820i.
"""

from __future__ import annotations

import select
import socket

IAC, DONT, DO, WONT, WILL, SB, SE = 255, 254, 253, 252, 251, 250, 240
ECHO, SGA = 1, 3


class CanalTelnet:
    def __init__(self, host: str, porta: int, timeout: float = 15):
        self.sock = socket.create_connection((host, porta), timeout=timeout)
        self.closed = False
        self._pronto = b""
        self._resto = b""

    def recv_ready(self) -> bool:
        if not self._pronto and not self.closed and select.select([self.sock], [], [], 0)[0]:
            try:
                dados = self.sock.recv(65535)
            except OSError:
                dados = b""
            if not dados:
                self.closed = True
            else:
                self._pronto += self._filtrar(dados)
        return bool(self._pronto)

    def recv(self, n: int) -> bytes:
        dados, self._pronto = self._pronto[:n], self._pronto[n:]
        return dados

    def send(self, texto: str) -> None:
        try:
            self.sock.sendall(texto.replace("\r\n", "\n").replace("\n", "\r\n").encode())
        except OSError:
            self.closed = True
            raise

    def close(self) -> None:
        self.closed = True
        try:
            self.sock.close()
        except OSError:
            pass

    def _filtrar(self, dados: bytes) -> bytes:
        """Tira as negociações IAC do fluxo e responde a elas."""
        buf, self._resto = self._resto + dados, b""
        saida, i = bytearray(), 0
        while i < len(buf):
            if buf[i] != IAC:
                saida.append(buf[i])
                i += 1
                continue
            if i + 1 >= len(buf):
                self._resto = buf[i:]
                break
            cmd = buf[i + 1]
            if cmd == IAC:
                saida.append(IAC)
                i += 2
            elif cmd in (DO, DONT, WILL, WONT):
                if i + 2 >= len(buf):
                    self._resto = buf[i:]
                    break
                opt = buf[i + 2]
                if cmd == DO:
                    self.sock.sendall(bytes([IAC, WONT, opt]))
                elif cmd == WILL:
                    self.sock.sendall(bytes([IAC, DO if opt in (ECHO, SGA) else DONT, opt]))
                i += 3
            elif cmd == SB:
                fim = buf.find(bytes([IAC, SE]), i)
                if fim < 0:
                    self._resto = buf[i:]
                    break
                i = fim + 2
            else:
                i += 2
        return bytes(saida)
