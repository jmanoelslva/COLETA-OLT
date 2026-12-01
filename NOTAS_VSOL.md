# VSOL GPON (V1600G) — notas da CLI

Manual "GPON OLT CLI User Manual V2.1" (2023) e captura de 29/11/2026 em duas
OLTs: V1600G1-B (V1.4.7R, 8 PONs, 415 ONUs) e V1600G2-B (V1.4.5R, 16 PONs,
129 ONUs). Saídas reais em `tools/capturas/vsol*` (fora do Git).

## Acesso

- Telnet (23) e SSH (22, OpenSSH 7.3). Usamos Telnet.
- `Login:` / `Password:` → `OLT>` → `enable` (pede senha) → `OLT#` →
  `configure terminal` → `OLT(config)#` → `interface gpon 0/N` → `OLT(config-pon-0/N)#`.
- Paginação (`--More--`): `terminal length 0` no modo `#` (vale só para a sessão).
- **Alarmes na tela**: a OLT imprime alarmes no meio da sessão (`ONU Port Los ...`),
  inclusive logo depois do `Login:`, o que atrasa a detecção do prompt.
  Desligar e salvar (modo config): `alarm all print disable`, depois `write`.
  Os alarmes continuam registrados (colunas record/trap/remote de
  `show alarm configuration`).
- Colunas alinhadas com `ESC[nC` (cursor n colunas à frente), não espaços:
  a sessão troca por n espaços antes de tirar os outros códigos ANSI.
- Erros: `% Unknown command.`, `% Command incomplete.`.
- Várias falhas seguidas (login ou comando) bloqueiam por 60 s
  (`Too many failer. Please retry after :60s`) e a OLT fecha a sessão.

## Comandos (modo `config-pon-0/N`, ~0,4 s cada, salvo indicado)

| Comando | O que traz |
|---|---|
| `show onu state` | `GPON0/N:ID`, admin, OMCC, fase (`working`/`offline`), serial (`MONU0094bd15`) |
| `show onu time-stamp` | Último registro, última queda, **motivo** (`Power Off`, `Onu Los`, `N/A`), tempo no ar (`7 09:03:06`). Datas `2026:11:29 10:12:47` |
| `show pon onu all rx-power` | **RX na ONU e RX na OLT** de toda a PON (~5 s). Offline: `N/A N/A`. SFP sem RX por ONU: `N/A -1` |
| `show onu info` | Modelo, perfil, modo de autenticação |
| `show onu 1-128 distance` | `onu 1 Distance: 1259m` |
| `show onu 1-128 desc` | `onu 1 Description: GPON0/1:1` (padrão = sem descrição) |
| `show onu <id> time-stamp` / `show pon onu <id> rx-power` / `show onu <id> distance` | O mesmo para uma ONU |
| `show pon optical transceiver` | SFP da PON: temperatura, tensão, bias, TX (sem RX) |

Modo config: `show version` (modelo, firmware), `show sys cpu-usage` (~3 s),
`show sys mem`, `show sys running-time`, `show fan` (estado e temperatura do
chassi), `show sys power` (fontes), `show time` + `show sys timezone`.

`show alarm` só tem `oamlog` e `pon`: sem lista de alarmes ativos.

## Como o coletor usa (coletor/vsol/)

| Coleta | Comandos | Tempo (8 PONs / 16 PONs) |
|---|---|---|
| Alarmes (5 min) | relógio; por PON `show onu state`, `show onu time-stamp` | 23 s / 38 s |
| Equipamento (5 min) | versão, CPU, memória, uptime, fan, fontes, relógio; SFP por PON | 22 s / 35 s |
| ONUs (15 min) | por PON: state, time-stamp, rx-power, info, distance, desc | 66 s / 63 s |
| ONU sob demanda | state da PON, time-stamp, rx-power e distance da ONU | ~3,5 s |

- Serial = coluna Serial Number em maiúsculas (formato do Controllr).
- Queda: hora e motivo do time-stamp (exatos). `Power Off` = dying gasp,
  `Onu Los` = LOS. Volta: hora do último registro.
- ONU offline = alarme ativo com o motivo da última queda.
- RX na OLT vem no ciclo de ONUs: sem ciclo próprio de RX OLT.

## Portas LAN da ONU

`show onu <onu> eth` dentro de `interface gpon 0/<pon>`: um bloco por porta (`Interface: eth_0/N`),
`Speed status` (`full-1000` ou `unknown` sem cabo), `Link status` (up/down), `Admin status` (enable/disable).
