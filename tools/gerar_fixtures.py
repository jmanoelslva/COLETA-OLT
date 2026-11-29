"""Copia as capturas reais (tools/capturas, fora do Git) para tests/fixtures
trocando seriais de ONU e nomes de clientes por valores fictícios."""

from __future__ import annotations

import re
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ORIGEM = RAIZ / "tools" / "capturas"
DESTINO = RAIZ / "tests" / "fixtures"

# nome da fixture → trecho do nome da captura (a mais recente vence)
MAPA = {
    "ont_info_todas.txt": "_show_ont_info_1_all.txt",
    "ont_info_online.txt": "_show_ont_info_1_1.txt",
    "ont_info_offline.txt": "_show_ont_info_1_4.txt",
    "optical_todas.txt": "_show_ont_optical_info_1_all.txt",
    "optical_uma.txt": "_show_ont_optical_info_1_1.txt",
    "optical_offline.txt": "_show_ont_optical_info_1_4.txt",
    "ddm_com_onus.txt": "_show_port_ddm_info_1_with_onu_optical.txt",
    "ddm_porta.txt": "_show_port_ddm_info_1.txt",
    "alarmes_ativos.txt": "_show_alarm_active_all.txt",
    "alarmes_historico.txt": "_show_alarm_history_all.txt",
    "firmware.txt": "_show_firmware_info.txt",
    "cpu.txt": "_show_cpu.txt",
    "fan.txt": "_show_fan.txt",
    "power.txt": "_show_power_state.txt",
    "memoria.txt": "_show_memory.txt",
    "temperatura.txt": "_show_temperature.txt",
    "versao.txt": "_show_version.txt",
    "uptime.txt": "_show_uptime.txt",
    "time.txt": "_show_time.txt",
}

MAPA.update({
    "datacom_onus_porta.txt": "_show_interface_gpon_1_1_1_onu.txt",
    "datacom_onus_porta2.txt": "_show_interface_gpon_1_1_2_onu.txt",
    "datacom_onu_online.txt": "_show_interface_gpon_1_1_1_onu_2.txt",
    "datacom_onu_offline.txt": "_show_interface_gpon_1_1_1_onu_91.txt",
    "datacom_rssi.txt": "_show_interface_gpon_1_1_1_onu_2_rssi.txt",
    "datacom_rssi_offline.txt": "_show_interface_gpon_1_1_1_onu_91_rssi.txt",
    "datacom_alarmes.txt": "_show_alarm.txt",
    "datacom_cpu.txt": "_show_system_cpu.txt",
    "datacom_memoria.txt": "_show_system_memory.txt",
    "datacom_ambiente.txt": "_show_environment.txt",
    "datacom_plataforma.txt": "_show_platform.txt",
    "datacom_transceivers.txt": "_show_interface_transceivers.txt",
    "datacom_firmware.txt": "_show_firmware.txt",
    "datacom_uptime.txt": "_show_system_uptime.txt",
    "datacom_contagem.txt": "_show_onu_global_count.txt",
    "datacom_erro_sintaxe.txt": "_show_interface_gpon_1_1_1_onu_rssi.txt",
    "datacom_portas_gpon.txt": "_show_interface_gpon.txt",
})

# Firmware V3.x (capturas do cadastro "teste") → fixtures "v3_*".
MAPA_V3 = {
    "v3_ont_info_todas.txt": "teste_show_ont_info_1_all.txt",
    "v3_ont_info_online.txt": "teste_show_ont_info_1_1.txt",
    "v3_optical_todas.txt": "teste_show_ont_optical_info_1_all.txt",
    "v3_optical_uma.txt": "teste_show_ont_optical_info_1_1.txt",
    "v3_ddm_porta.txt": "teste_show_port_ddm_info_1.txt",
    "v3_alarmes_ativos.txt": "teste_show_alarm_active_all.txt",
    "v3_cpu.txt": "teste_show_cpu.txt",
    "v3_power.txt": "teste_show_power_state.txt",
    "v3_temperatura.txt": "teste_show_temperature.txt",
    "v3_uptime.txt": "teste_show_uptime.txt",
}
# O histórico V3 tem milhares de linhas: a fixture fica com o começo.
LINHAS_HISTORICO_V3 = 120

# Intelbras 8820i: serial de 8 hex (status/inventário); vendor + 8 hex se aparecer junto.
MAPA_INTELBRAS = {
    "intelbras_onu_status.txt": "_onu_status_gpon_4.txt",
    "intelbras_onu_status_uma.txt": "_onu_status_gpon_4_onu_13.txt",
    "intelbras_onu_status_detalhe.txt": "_onu_status_gpon_4_details.txt",
    "intelbras_inventario.txt": "_onu_inventory_gpon_4.txt",
    "intelbras_descricoes.txt": "_onu_description_show.txt",
    "intelbras_alarmes.txt": "_alarm_show.txt",
    "intelbras_card.txt": "_card_stats.txt",
    "intelbras_shelf.txt": "_shelfctrl_monitor.txt",
    "intelbras_firmware.txt": "_firmware_show.txt",
    "intelbras_portas.txt": "_olt_show_port.txt",
    "intelbras_sfp.txt": "_sfp_show_gpon_1.txt",
}

seriais: dict[str, str] = {}
hex_intelbras: dict[str, str] = {}


def _hex(h: str) -> str:
    if h not in hex_intelbras:
        hex_intelbras[h] = f"{0xA0000000 + len(hex_intelbras) + 1:08X}"
    return hex_intelbras[h]


# Intelbras 4840E (EPON): capturas de 29/11 pelo nome exato (outros fabricantes usam os mesmos comandos).
MAPA_EPON = {
    "epon_onu_status.txt": "20261129_130104_show_onu_status.txt",
    "epon_optico.txt": "20261129_130556_show_onu_optical_info.txt",
    "epon_optico_pon.txt": "20261129_130558_show_onu_optical_info_pon_1.txt",
    "epon_versao.txt": "20261129_130049_show_version.txt",
    "epon_sistema.txt": "20261129_130050_show_system.txt",
    "epon_clock.txt": "20261129_130422_show_clock.txt",
    "epon_clock_errado.txt": "20261129_130051_show_clock.txt",
    "epon_cpu.txt": "20261129_130052_show_cpu_utilization.txt",
    "epon_memoria.txt": "20261129_130053_show_memory.txt",
    "epon_opm_pon.txt": "20261129_130113_show_opm_diagnosis.txt",
    "epon_erro.txt": "20261129_130129_show_onu_description_0_1_2.txt",
}
macs: dict[str, str] = {}

# VSOL GPON (capturas de 29/11 pelo nome exato; vsol8 = V1600G1-B, vsol16 = V1600G2-B).
MAPA_VSOL = {
    "vsol_estado.txt": "vsol8_20261129_135649_show_onu_state.txt",
    "vsol_horarios.txt": "vsol8_20261129_135649_show_onu_time_stamp.txt",
    "vsol_sinais.txt": "vsol8_20261129_135653_show_pon_onu_all_rx_power.txt",
    "vsol_info.txt": "vsol8_20261129_135540_show_onu_info.txt",
    "vsol_distancias.txt": "vsol8_20261129_135601_show_onu_1_128_distance.txt",
    "vsol_descricoes.txt": "vsol8_20261129_135602_show_onu_1_128_desc.txt",
    "vsol_sfp.txt": "vsol8_20261129_135511_show_pon_optical_transceiver.txt",
    "vsol_versao.txt": "vsol8_20261129_135603_show_version.txt",
    "vsol_versao16.txt": "vsol16_20261129_135735_show_version.txt",
    "vsol_cpu.txt": "vsol8_20261129_135607_show_sys_cpu_usage.txt",
    "vsol_memoria.txt": "vsol8_20261129_135647_show_sys_mem.txt",
    "vsol_uptime.txt": "vsol8_20261129_135607_show_sys_running_time.txt",
    "vsol_fan.txt": "vsol8_20261129_135607_show_fan.txt",
    "vsol_fontes.txt": "vsol8_20261129_135648_show_sys_power.txt",
    "vsol_fuso.txt": "vsol8_20261129_135648_show_sys_timezone.txt",
    "vsol_hora.txt": "vsol8_20261129_135608_show_time.txt",
    "vsol_horarios_uma.txt": "vsol16_20261129_135902_show_onu_1_time_stamp.txt",
    "vsol_sinais_uma.txt": "vsol16_20261129_135903_show_pon_onu_1_rx_power.txt",
    "vsol_distancia_uma.txt": "vsol16_20261129_135903_show_onu_1_distance.txt",
    "vsol_erro.txt": "vsol8_20261129_135505_show_onuinfo.txt",
}


def anonimizar_vsol(texto: str) -> str:
    sys.path.insert(0, str(RAIZ))
    from coletor.cdata.sessao import _sem_ansi

    texto = _sem_ansi(texto)
    # Serial de 12 caracteres na coluna Serial Number / AuthInfo ou depois de "sn ".
    texto = re.sub(r"(?<=\s)(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{12}(?=\s|$)",
                   lambda m: _serial(m) if not m[0].isdigit() else m[0], texto, flags=re.M)
    texto = re.sub(r"(Olt Serial Number:\s*)\S+", r"\1TESTE0000001", texto)
    return re.sub(r"OLT-[A-Z0-9-]+(?=[(>#])", "OLT-TESTE", texto)


# ZTE C610 (capturas de 29/11 pelo nome exato, OLT de 16 portas).
MAPA_ZTE = {
    "zte_estado.txt": "zte2_20261129_143203_show_gpon_onu_state_gpon_olt_1_3_4.txt",
    "zte_base.txt": "zte2_20261129_143203_show_gpon_onu_baseinfo_gpon_olt_1_3_4.txt",
    "zte_onu_rx.txt": "zte2_20261129_143204_show_pon_power_onu_rx_gpon_olt_1_3_4.txt",
    "zte_olt_rx.txt": "zte2_20261129_143205_show_pon_power_olt_rx_gpon_olt_1_3_4.txt",
    "zte_atenuacao.txt": "zte2_20261129_142230_show_pon_power_attenuation_gpon_onu_1_3_1_1.txt",
    "zte_detalhe.txt": "zte2_20261129_142256_show_gpon_onu_detail_info_gpon_onu_1_3_1_1.txt",
    "zte_detalhe_los.txt": "zte2_20261129_143044_show_gpon_onu_detail_info_gpon_onu_1_3_4_6.txt",
    "zte_alarmes.txt": "zte2_20261129_143056_show_alarm_current.txt",
    "zte_historico.txt": "zte2_20261129_143116_show_alarm_history_start_time_11_29_2026_00_00_00.txt",
    "zte_placas.txt": "zte2_20261129_142215_show_card.txt",
    "zte_processador.txt": "zte2_20261129_143141_show_processor.txt",
    "zte_software.txt": "zte2_20261129_143142_show_software.txt",
    "zte_temperatura.txt": "zte2_20261129_142257_show_temperature_detail_1.txt",
    "zte_sfp.txt": "zte2_20261129_143142_show_optical_module_info_gpon_olt_1_3_1.txt",
    "zte_relogio.txt": "zte2_20261129_142216_show_clock.txt",
    "zte_erro.txt": "zte2_20261129_142215_show_version.txt",
}


def anonimizar_zte(texto: str) -> str:
    def sn(m: re.Match) -> str:
        return _serial(m)

    texto = re.sub(r"(?<=SN:)[A-Za-z0-9]{12}\b", sn, texto)
    texto = re.sub(r"(?<=Serial number:)(\s*)([A-Za-z0-9]{12})\b", lambda m: m[1] + _serial(re.match(r".+", m[2])),
                   texto)
    texto = re.sub(r"\bONU_[A-Za-z0-9]{12}\b", lambda m: "ONU_" + _serial(re.match(r".+", m[0][4:])), texto)
    texto = re.sub(r"(Sequence-Number:\s*)\S+", r"\g<1>TESTE0000001", texto)
    texto = re.sub(r"(Serial-Number\s*:\s*)\S+", r"\g<1>TESTE0000002", texto)
    return re.sub(r"ZTE-C610-\d+", "ZTE-TESTE", texto)


def anonimizar_epon(texto: str) -> str:
    def mac(m: re.Match) -> str:
        if m[0] not in macs:
            n = len(macs) + 1
            macs[m[0]] = f"02:00:00:00:{n >> 8:02x}:{n & 0xFF:02x}"
        return macs[m[0]]

    texto = re.sub(r"\b(?:[0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}\b", mac, texto)
    texto = re.sub(r"(product serial no\.\s*:)\S+", r"\1TESTE0000001", texto)
    return re.sub(r"OLT_[A-Z0-9_]+", "OLT_TESTE", texto)


def anonimizar_intelbras(texto: str) -> str:
    sys.path.insert(0, str(RAIZ))
    from coletor.cdata.sessao import _sem_ansi

    texto = _sem_ansi(texto)
    texto = re.sub(r"\b([A-Za-z]{4})([0-9A-F]{8})\b", lambda m: m[1] + _hex(m[2]), texto)
    texto = re.sub(r"(?<=\s)(?=[0-9A-F]*[0-9])[0-9A-F]{8}(?=\s)", lambda m: _hex(m[0]), texto)
    # `onu description show`: troca o texto da descrição.
    if texto.startswith("# onu description show"):
        texto = re.sub(r"^(\s*gpon\s+(\d+)\s+onu\s+(\d+)\s+)\S.*$", r"\1CLIENTE-\2-\3", texto, flags=re.M)
    return texto


nomes: dict[str, str] = {}


def _serial(m: re.Match) -> str:
    sn = m.group(0)
    if sn not in seriais:
        seriais[sn] = f"TEST{len(seriais) + 1:08X}"
    return seriais[sn]


def anonimizar(texto: str) -> str:
    # Serial de ONU: 12 caracteres alfanuméricos com ao menos um dígito, como coluna ou "SN : ...".
    texto = re.sub(r"(?<=\s)(?=[A-Z0-9]*\d)[A-Z0-9]{12}(?=\s)", _serial, texto)
    # V3: "ONU-SN(ZTEGD1BC2714)" nos alarmes e "SN : X (XXXX-XXXXXXXX)" no detalhe.
    texto = re.sub(r"(?<=ONU-SN\()[^)]+(?=\))", _serial, texto)
    texto = re.sub(r"(?<=\()[0-9A-F]{4}-[0-9A-F]{8}(?=\))", lambda m: _serial(m)[:4] + "-" + _serial(m)[4:], texto)
    texto = re.sub(r"\bOLT-[A-Z0-9-]+(?=[>#(])", "OLT-TESTE", texto)

    def _nome(m: re.Match) -> str:
        n = m.group(2)
        if n not in nomes:
            nomes[n] = f"CLIENTE-{len(nomes) + 1:03d}"
        return m.group(1) + nomes[n]

    texto = re.sub(r"^([ \t]*(?:Description|Name)[ \t]*:[ \t]*)(\S.*?)[ \t]*$", _nome, texto, flags=re.M)
    # C-DATA V3: nome do cliente na 11ª coluna (Desc) de `show ont info <porta> all`.
    if re.search(r"\bDesc\s*$", texto, re.M):
        texto = re.sub(r"^([ \t]*\d+/\d+(?:[ \t]+\S+){8}[ \t]+)(\S.*?)([ \t]*)$",
                       lambda m: _nome(m) + m.group(3), texto, flags=re.M)
    # Datacom: nome do cliente na última coluna da lista de ONUs.
    return re.sub(r"^(\d+/\d+/\d+[ \t].*?(?:N/A|-?\d+\.\d+)[ \t]+(?:N/A|-?\d+\.\d+)[ \t]+)(\S.*?)([ \t]*)$",
                  lambda m: _nome(m) + m.group(3), texto, flags=re.M)


def _intelbras(arquivos: list[Path]) -> None:
    for destino, trecho in MAPA_INTELBRAS.items():
        candidatos = [a for a in arquivos if a.name.endswith(trecho)]
        if not candidatos:
            print(f"faltando: {trecho}")
            continue
        (DESTINO / destino).write_text(anonimizar_intelbras(candidatos[-1].read_text(encoding="utf-8")),
                                       encoding="utf-8")
        print(f"ok: {destino}")
    for mapa, anonimizar_ in ((MAPA_EPON, anonimizar_epon), (MAPA_VSOL, anonimizar_vsol), (MAPA_ZTE, anonimizar_zte)):
        for destino, nome in mapa.items():
            if not (ORIGEM / nome).exists():
                print(f"faltando: {nome}")
                continue
            (DESTINO / destino).write_text(anonimizar_((ORIGEM / nome).read_text(encoding="utf-8")),
                                           encoding="utf-8")
            print(f"ok: {destino}")


def main() -> None:
    DESTINO.mkdir(parents=True, exist_ok=True)
    arquivos = sorted(ORIGEM.glob("*.txt"))
    _intelbras(arquivos)
    # `--intelbras`: só as da Intelbras (as outras dependem de capturas antigas).
    if "--intelbras" in sys.argv:
        return
    for destino, trecho in MAPA.items():
        candidatos = [a for a in arquivos if a.name.endswith(trecho) and not a.name.startswith("teste_")]
        if not candidatos:
            print(f"faltando: {trecho}")
            continue
        (DESTINO / destino).write_text(anonimizar(candidatos[-1].read_text(encoding="utf-8")), encoding="utf-8")
        print(f"ok: {destino}")
    for destino, nome in MAPA_V3.items():
        if not (ORIGEM / nome).exists():
            print(f"faltando: {nome}")
            continue
        (DESTINO / destino).write_text(anonimizar((ORIGEM / nome).read_text(encoding="utf-8")), encoding="utf-8")
        print(f"ok: {destino}")
    hist = ORIGEM / "teste_show_alarm_history_all.txt"
    if hist.exists():
        linhas = hist.read_text(encoding="utf-8").splitlines()
        (DESTINO / "v3_alarmes_historico.txt").write_text(
            anonimizar("\n".join(linhas[:LINHAS_HISTORICO_V3] + linhas[-2:]) + "\n"), encoding="utf-8")
        print("ok: v3_alarmes_historico.txt")


if __name__ == "__main__":
    main()
