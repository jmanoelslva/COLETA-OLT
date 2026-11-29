# Intelbras OLT 4840E (EPON) — notas da CLI

Manual do usuário (02/23), roteiro de comandos do usuário
(`OLT-INTELBRAS-4840E.txt`) e captura de 29/11/2026 numa 4840E em produção
(`OLT-04P V100R001B01D001P007SP6`, 4 PONs, 189 ONUs). Saídas reais
em `tools/capturas/` (fora do Git).

## Acesso

- Telnet (porta 23) habilitado de fábrica; SSH (`GCOM`) desligado de fábrica.
- Login `Username(1-32 chars):` / `Password(1-16 chars):`.
- Modos: `OLT>` → `enable` → `OLT#` → `configure terminal` → `OLT(config)#`
  → `interface pon 0/N` → `OLT(config-if-pon-0/N)#`; `onu 0/N/M` → `OLT(onu-0/N/M)#`.
- Sem paginação nesta OLT (log de 4.022 linhas veio inteiro).
- Confirmação (`copy running-config startup-config`) lê uma tecla: o `\n`
  depois do Enter vira a resposta padrão `n`. Mandar `comando\ry`.
- Timeout da sessão: 20 min.

## Comandos de leitura (modo config, salvo indicado)

| Comando | O que traz | Tempo |
|---|---|---|
| `show onu-status` | **Todas as PONs**: ONU `0/P/O`, MAC, distância (m), RegisterTime `aa/mm/dd hh:mm:ss`, tipo, software, `Up`/`Down`. Rodapé `Total onu entries: N .` / `onu online : N .` | 2 s |
| `show onu-status 0/P/O` | A mesma linha para uma ONU | 1 s |
| `show onu-optical-info [pon P]` | **Sinal na ONU** de todas as ONUs online: temp, tensão, bias, TX e RX (`mw/dBm`) | 3 s |
| `show opm diagnosis` (interface pon) | SFP da PON: temp, tensão, bias, TX, RX | 1 s |
| `show version` | Firmware, hardware, serial, MAC | 1 s |
| `show system` | Nome, uptime (`3 day 23 hour 37 minute 49 second`), produto | 1 s |
| `show cpu-utilization` | `CPU Idle : 49 %` | 1 s |
| `show memory` | Total e livre (MB) | 1 s |
| `show clock` | `Sun 2026/11/29 13:04:20 Brasilia -03:00` | 1 s |
| `show sntp client` | Estado do SNTP, servidores | 1 s |

## O que não serve ou não existe

- `show opm-rx-power` (interface pon): RX "por ONU" igual ao RX do SFP da PON
  (41 ONUs em −24,60, 6 em −24,0). **Não é o RX da ONU na OLT.** Sem RX na OLT.
- `show onu-description` só dentro de `onu 0/P/O`; nenhuma ONU conferida tem descrição.
- `show onu-opm-diagnosis` só dentro de `onu 0/P/O` (uma por vez); o
  `show onu-optical-info` substitui.
- Sem lista de alarmes ativos nem histórico de quedas com motivo. O único
  registro é `show logging buffered` (21 s, 4.093 entradas), que na captura
  estava tomado por 3.922 `ONU: 0/1/13 ... power off` em 1 h30, da mesma ONU
  (que estava Up). Não usado.

## Como o coletor usa (coletor/intelbras_epon/)

| Coleta | Comandos | Tempo (189 ONUs) |
|---|---|---|
| Alarmes (5 min) | `show clock`, `show onu-status` | ~4,5 s |
| Equipamento (5 min) | `show clock/version/system/cpu-utilization/memory`; `show opm diagnosis` por PON | ~10 s |
| ONUs (15 min) | `show onu-status`, `show onu-optical-info` | ~4 s |
| ONU sob demanda | `show onu-status 0/P/O`, `show onu-optical-info pon P` | ~2 s |

- Serial = MAC sem `:` em maiúsculas (formato do Fibra Registrada do Controllr).
- Queda = `Up`→`Down` entre duas leituras (hora estimada = hora da leitura,
  sem motivo). Volta = `Down`→`Up` com a hora do RegisterTime (exata).
- ONU `Down` = alarme ativo "ONU fora do ar" até voltar.
- Datas da OLT: fuso do `show clock` e desconto do desvio do relógio.

## Relógio

A OLT pode vir com fuso `CCT +08:00` e sem SNTP. Ajuste (modo config):
`clock timezone Brasilia -3`, `sntp client mode unicast`,
`sntp server <NTP interno>`, `sntp server backup <reserva>`, `sntp client`;
salvar com `copy running-config startup-config` (responder `y`). A OLT pode
não ter rota para a internet: usar um NTP alcançável pela rede de gerência.
