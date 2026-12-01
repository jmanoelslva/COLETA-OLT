# ZTE ZXA10 C610 (Titan) — notas da CLI

Lista de comandos do usuário (`comandos-zte-c610`), levantamento no Controllr e
captura de 29/11/2026 numa C610 V1.2.2 (placa GVGH de 16 portas no slot 3,
297 ONUs). Saídas reais em `tools/capturas/zte*` (fora do Git).

## Acesso

- Telnet (23) e SSH (22). Usamos Telnet. `Username:` / `Password:` e o login já
  cai no modo `#` (`ZTE-C610-02#`).
- `terminal length 0` (sem paginação) e `terminal width 512`: com 80 colunas a
  linha do alarme quebra no meio ("clea\nred at").
- Erros: `%Error 140303: Invalid input`, `%Error 140305: Incomplete command`.
  Porta sem ONU: `%Error 230285: No related information to show.` = lista vazia.
- `?` depois de um comando completo faz a OLT executá-lo em seguida: só usar em
  comando incompleto (o `show alarm history ?` rodou o histórico inteiro, >2 min).
- Logout: a OLT fecha a conexão no `exit`.
- Hora local sem offset (`show clock`: `14:22:16 America/Maceio Sun Nov 29 2026`).

## Interfaces

`gpon_olt-<shelf>/<slot>/<porta>` e `gpon_onu-<shelf>/<slot>/<porta>:<onu>`
(ex.: `gpon_onu-1/3/1:1`). Placas: `show card` (GVGH = GPON 16 portas).

## Comandos (todos ~0,5–1 s)

| Comando | O que traz |
|---|---|
| `show gpon onu state gpon_olt-1/3/P` | Admin, OMCC e **fase**: `working`, `DyingGasp`, `LOS`, `OffLine`... (o motivo da ONU fora) |
| `show gpon onu baseinfo gpon_olt-1/3/P` | Modelo (`ZTE-F601`), modo e `SN:42061D738D98` |
| `show pon power onu-rx gpon_olt-1/3/P` | RX na ONU de toda a porta; offline = `N/A` |
| `show pon power olt-rx gpon_olt-1/3/P` | RX na OLT de toda a porta; offline = `no signal` |
| `show pon power attenuation gpon_onu-...` | RX/TX na OLT e na ONU de uma ONU, com atenuação |
| `show gpon onu detail-info gpon_onu-...` | Nome, descrição, distância (m), tempo online e as 10 últimas entradas/saídas com causa (`DyingGasp`, `LOS`) |
| `show gpon remote-onu interface eth gpon_onu-<shelf>/<slot>/<pon>:<onu>` | Portas LAN: `Speed status` (`full-1000`, `full-100`, `unknown` sem cabo), `Operate status` (enable/disable), `Admin status` (lock = desativada) |
| `show pon onu offline information gpon_olt-...` | Só contagem de quedas (dia/hora) |
| `show alarm current` | Alarmes ativos: ID, código, nível, `occurred at HH:MM:SS MM-DD-AAAA`, texto com `(rack 1 shelf 1 slot 3 port 5 onu 25)` |
| `show alarm history start-time MM-DD-AAAA HH:MM:SS` | Histórico desde a data: início e `cleared at` (fim). Sem filtro é enorme |
| `show processor` | CPU (5 s/1 min/5 min/pico) e memória da MPU |
| `show software` | Modelo, versão e uptime |
| `show temperature detail 1` | Temperaturas das placas e do ambiente |
| `show optical-module-info gpon_olt-...` | SFP da PON: fabricante, modelo, serial, temperatura, tensão, TX, bias |

Textos de alarme de ONU: `GPON alarm link olt dgi` (energia),
`GPON alarm link olt losi(lobi)` (sinal), `XPON alarm Olt Rx Power Low`.
Nível: 1 crítico, 2 maior, 5 aviso.

## O que o Controllr lê (para comparar)

Estado, serial, modelo, RX/TX na ONU e RX/TX na OLT. Não lê distância. Os
comandos dele rodam no servidor e não aparecem na interface.

## Como o coletor usa (coletor/zte/)

| Coleta | Comandos | Tempo (297 ONUs, 16 portas) |
|---|---|---|
| Alarmes (5 min) | `show alarm current`, `show alarm history start-time <ontem> 00:00:00` | ~7 s |
| Equipamento (5 min) | relógio, software, processor, temperatura; módulo óptico por porta | ~14 s |
| ONUs (15 min) | por porta: state, baseinfo, onu-rx, olt-rx; detail-info de 40 ONUs por ciclo | ~78 s |
| ONU sob demanda | state e baseinfo da porta, detail-info e attenuation da ONU | ~2 s |

- Uma placa GPON por cadastro: "Frame/slot" = `shelf/slot` (`1/3`); com `0/0`
  a placa é descoberta pelo `show card`.
- Serial = `SN:` do baseinfo em maiúsculas.
- Motivo da ONU fora = fase (`DyingGasp`/`LOS`); quedas e voltas com hora
  exata pelo histórico de alarmes.
