"""O que muda por fabricante: classe de sessão, rotinas de coleta e como o
"sinal na OLT" é dividido em pedaços pequenos (para não travar a fila)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

from . import coletas as cdata
from .cdata.sessao import SessaoCData
from .datacom import coletas as datacom
from .datacom.sessao import SessaoDatacom
from .intelbras import coletas as intelbras
from .intelbras.sessao import SessaoIntelbras
from .intelbras_epon import coletas as intelbras_epon
from .intelbras_epon.sessao import SessaoIntelbrasEpon
from .vsol import coletas as vsol
from .vsol.sessao import SessaoVsol
from .zte import coletas as zte
from .zte.sessao import SessaoZte
from .huawei import coletas as huawei
from .huawei.sessao import SessaoHuawei

Rotina = Callable[..., dict]


@dataclass(frozen=True)
class Driver:
    sessao: type
    # tipo → (prioridade, parâmetro de intervalo, função). Menor prioridade roda antes.
    tipos: dict[str, tuple[int, str, Rotina]]
    # Pedaços de uma volta de "sinal na OLT" (kwargs para funcao_rx).
    itens_rx: Callable[..., list[dict]]
    funcao_rx: Rotina
    consultar_onu: Rotina
    # Ciclo próprio de "RX OLT" ligado? (C-DATA: desligado, ver abaixo)
    coleta_rx_olt: bool = True


CDATA = Driver(
    sessao=SessaoCData,
    tipos={
        "alarmes": (0, "intervalo_alarmes_s", cdata.coletar_alarmes),
        "sistema": (1, "intervalo_sistema_s", cdata.coletar_sistema),
        "onus": (2, "intervalo_onus_s", cdata.coletar_onus),
    },
    # Uma porta por vez (~1 min cada).
    itens_rx=lambda olt, banco, estado, portas=None: [{"portas": [p]} for p in (portas or olt.portas_pon)],
    funcao_rx=cdata.coletar_rx_olt,
    consultar_onu=cdata.consultar_onu,
    # Desligado: na V1.x o `ddm-info ... with-onu-optical` pesa na CPU; na V3.x o RX OLT vem no ciclo de ONUs.
    coleta_rx_olt=False,
)

DATACOM = Driver(
    sessao=SessaoDatacom,
    tipos={
        "alarmes": (0, "intervalo_alarmes_s", datacom.coletar_alarmes),
        "sistema": (1, "intervalo_sistema_s", datacom.coletar_sistema),
        "onus": (2, "intervalo_onus_s", datacom.coletar_onus),
    },
    # Uma ONU por vez (~3 s: detalhe + RSSI).
    itens_rx=datacom.itens_rodizio,
    funcao_rx=datacom.coletar_onu,
    consultar_onu=datacom.coletar_onu,
)

INTELBRAS = Driver(
    sessao=SessaoIntelbras,
    tipos={
        "alarmes": (0, "intervalo_alarmes_s", intelbras.coletar_alarmes),
        "sistema": (1, "intervalo_sistema_s", intelbras.coletar_sistema),
        "onus": (2, "intervalo_onus_s", intelbras.coletar_onus),
    },
    itens_rx=lambda olt, banco, estado, portas=None: [{"portas": [p]} for p in (portas or olt.portas_pon)],
    funcao_rx=intelbras.coletar_onus,
    consultar_onu=intelbras.consultar_onu,
    # O RX na OLT já vem no `onu status` do ciclo de ONUs.
    coleta_rx_olt=False,
)

INTELBRAS_EPON = Driver(
    sessao=SessaoIntelbrasEpon,
    tipos={
        # "alarmes": só `show onu-status` (quedas/voltas pela mudança de estado).
        "alarmes": (0, "intervalo_alarmes_s", intelbras_epon.coletar_alarmes),
        "sistema": (1, "intervalo_sistema_s", intelbras_epon.coletar_sistema),
        "onus": (2, "intervalo_onus_s", intelbras_epon.coletar_onus),
    },
    itens_rx=lambda olt, banco, estado, portas=None: [],
    funcao_rx=intelbras_epon.coletar_onus,
    consultar_onu=intelbras_epon.consultar_onu,
    # `show opm-rx-power` repete o RX da PON para todas as ONUs: sem RX na OLT.
    coleta_rx_olt=False,
)

VSOL = Driver(
    sessao=SessaoVsol,
    tipos={
        # "alarmes": estado + time-stamp por PON (quedas com hora e motivo).
        "alarmes": (0, "intervalo_alarmes_s", vsol.coletar_alarmes),
        "sistema": (1, "intervalo_sistema_s", vsol.coletar_sistema),
        "onus": (2, "intervalo_onus_s", vsol.coletar_onus),
    },
    itens_rx=lambda olt, banco, estado, portas=None: [],
    funcao_rx=vsol.coletar_onus,
    consultar_onu=vsol.consultar_onu,
    # O RX na OLT vem no `show pon onu all rx-power` do ciclo de ONUs.
    coleta_rx_olt=False,
)

ZTE = Driver(
    sessao=SessaoZte,
    tipos={
        "alarmes": (0, "intervalo_alarmes_s", zte.coletar_alarmes),
        "sistema": (1, "intervalo_sistema_s", zte.coletar_sistema),
        "onus": (2, "intervalo_onus_s", zte.coletar_onus),
    },
    itens_rx=lambda olt, banco, estado, portas=None: [],
    funcao_rx=zte.coletar_onus,
    consultar_onu=zte.consultar_onu,
    # O RX na OLT vem no `show pon power olt-rx` do ciclo de ONUs.
    coleta_rx_olt=False,
)

# Não validado em OLT real (ver NOTAS_HUAWEI.md).
HUAWEI = Driver(
    sessao=SessaoHuawei,
    tipos={
        "alarmes": (0, "intervalo_alarmes_s", huawei.coletar_alarmes),
        "sistema": (1, "intervalo_sistema_s", huawei.coletar_sistema),
        "onus": (2, "intervalo_onus_s", huawei.coletar_onus),
    },
    itens_rx=lambda olt, banco, estado, portas=None: [],
    funcao_rx=huawei.coletar_onus,
    consultar_onu=huawei.consultar_onu,
    coleta_rx_olt=False,
)

DRIVERS: dict[str, Driver] = {"cdata": CDATA, "datacom": DATACOM, "intelbras": INTELBRAS,
                              "intelbras_epon": INTELBRAS_EPON, "vsol": VSOL, "zte": ZTE,
                              "huawei": HUAWEI}
