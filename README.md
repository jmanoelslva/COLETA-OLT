# Coletor de OLTs

Serviço que entra nas OLTs por SSH, coleta alarmes, sinais das ONUs e
saúde do equipamento, guarda o histórico em SQLite e mostra tudo numa
interface web pensada para o técnico em campo. Integrado ao app técnico
pela API (histórico do sinal, quedas e portas LAN).

Fabricantes suportados: **C-DATA FD16xx** (testado na FD1616GS), **Datacom
DmOS** (testado no DM4610, DmOS 12.6), **Intelbras GPON 8820i** (firmware
2.106), **Intelbras EPON 4840E** (V100R001B01D001P007SP6), **VSOL GPON
V1600G** (V1600G1-B e V1600G2-B) e **ZTE ZXA10 C610** (V1.2.2), as quatro por
Telnet. Comandos e particularidades de cada CLI em [NOTAS_CDATA.md](NOTAS_CDATA.md),
[NOTAS_DATACOM.md](NOTAS_DATACOM.md), [NOTAS_INTELBRAS.md](NOTAS_INTELBRAS.md),
[NOTAS_INTELBRAS_EPON.md](NOTAS_INTELBRAS_EPON.md), [NOTAS_VSOL.md](NOTAS_VSOL.md) e [NOTAS_ZTE.md](NOTAS_ZTE.md).

As OLTs são cadastradas pela interface (**Cadastrar OLT**), com teste de
acesso antes de salvar. A senha fica criptografada no banco
(dados/chave.key — guarde no backup). O olts.toml é opcional: na subida,
as OLTs que estiverem nele e ainda não no banco são importadas.

## O que coleta (C-DATA)

| Coleta | Comandos | Intervalo padrão |
|---|---|---|
| Alarmes | `show alarm active all`, `show alarm history all`, `show time`, `show uptime` | 5 min |
| Equipamento | `show cpu/memory/temperature/fan/power state/firmware info/version`, `show port ddm-info <porta>` | 5 min |
| ONUs e RX ONU | `show ont info <porta> all`, `show ont optical-info <porta> all` (+ detalhe de até 40 ONUs por ciclo) | 15 min |
| RX OLT (sinal da ONU na OLT) | `show port ddm-info <porta> with-onu-optical` (~1 min por porta) | 15 min |

Intervalos, faixas de sinal e retenção (90 dias) mudam pela tela
**Configurações** ou `PUT /api/parametros`, valendo na hora. Também dá
para forçar qualquer coleta, de uma porta ou da OLT inteira, pelo botão
**Coletar agora**, e ler uma ONU na hora pela tela dela.

A CLI das OLTs atende **um comando por vez**, mesmo com várias sessões. Por
isso cada OLT tem uma sessão SSH e uma fila com prioridade (manual →
alarmes → equipamento → ONUs → sinal na OLT). O sinal na OLT roda em
pedaços (C-DATA: uma porta; Datacom: uma ONU; Intelbras: vem no ciclo de ONUs), e entre um pedaço e outro o
que for mais prioritário passa na frente. Uma coleta nunca é empilhada
sobre outra.

## Estrutura

- `coletor/` — backend Python (FastAPI + paramiko + SQLite)
  - `cdata/parsers.py` — leitura das saídas da CLI (testada com saídas reais anonimizadas em `tests/fixtures/`)
  - `cdata/sessao.py` — sessão SSH, navegação entre views (`config`, `interface gpon`)
  - `coletas.py` — o que cada coleta roda e grava
  - `datacom/` — parsers, sessão e coletas do DmOS
  - `drivers.py` — o que muda por fabricante
  - `agendador.py` — uma sessão e uma fila com prioridade por OLT, coleta forçada, limpeza
  - `alarmes.py` — catálogo de alarmes e correção das datas da OLT sem relógio
  - `analise.py` — faixas de sinal, degradação, diagnóstico por ONU e por PON
  - `inventario.py`, `cofre.py` — cadastro de OLTs com senha cifrada
  - `api.py` — API HTTP (e serve o frontend buildado)
- `frontend/` — interface (Vite + React + TypeScript)
- `tools/` — sessão SSH interativa de desenvolvimento, gerador de fixtures, simulador
- `deploy/` — instalador do servidor (`install.sh`), vhosts Apache/Nginx e [DEPLOY.md](deploy/DEPLOY.md)

## Deploy em produção

No mesmo servidor do PWA técnico, sem mexer nos arquivos dele. Duas formas:
**dentro do app técnico** (`tecnico.exemplo.com.br/olt/`, com o login do
técnico e menu "OLTs" no PWA) ou **domínio próprio** (com usuário e senha do
servidor web). Passo a passo e checklist em [deploy/DEPLOY.md](deploy/DEPLOY.md):

```bash
git clone https://github.com/jmanoelslva/COLETA-OLT.git /tmp/coleta-olt
sudo bash /tmp/coleta-olt/deploy/install.sh
```

O servidor precisa ter o IP liberado no SSH das OLTs. Para atualizar, rode o mesmo
`install.sh`: ele baixa a versão nova antes das perguntas e recomeça sozinho se o próprio
instalador mudou; se parar no meio, o serviço volta a subir com a versão anterior.

## Rodando local

```bash
python -m venv .venv
.venv/Scripts/activate                 # Windows
pip install -r requirements-dev.txt
cp olts.example.toml olts.toml         # preencha usuário/senha
python -m coletor                      # API + agendador em http://127.0.0.1:8090
```

```bash
cd frontend
npm install
npm run dev                            # http://localhost:5174 (proxy /api → 8090)
```

Sem OLT por perto: `python tools/simular.py` cria um banco com 3 dias de
histórico a partir das fixtures, e `python tools/dev.py` sobe a API com
ele (OLT "simulada", coleta pausada).

Testes: `python -m pytest`.

## Variáveis de ambiente

| Variável | Padrão | |
|---|---|---|
| `COLETOR_OLTS` | `./olts.toml` | inventário de OLTs (tem senha: `chmod 600`) |
| `COLETOR_DADOS` | `./dados` | SQLite e `known_hosts` das OLTs |
| `COLETOR_API_TOKEN` | vazio | se definido, a API exige `X-Api-Token` (obrigatório em produção) |
| `COLETOR_HOST` / `COLETOR_PORTA` | `127.0.0.1` / `8090` | onde a API escuta |
| `COLETOR_CORS` | `http://localhost:5174` | origens permitidas, separadas por vírgula |
| `COLETOR_SERVICO_TOKEN` | vazio (o instalador gera no modo técnico) | token do backend do app técnico para `/api/integracao/*`; vazio desliga a integração |

## Segurança

- **Admin do coletor**: ver as OLTs, alarmes e ONUs e forçar coletas é para
  qualquer técnico; cadastrar, editar e excluir OLTs, ver o cadastro
  (credenciais), testar acesso e mudar as Configurações (intervalos, faixas,
  IPs liberados) só com o login de admin — botão **Admin** no alto da tela.
  Usuário e senha próprios, guardados só como hash scrypt; sessão de 8 h em
  cookie HttpOnly; 5 tentativas erradas bloqueiam o IP por 15 minutos. O
  instalador pergunta na primeira vez; para trocar pelo servidor:
  `cd /opt/coletor-olt && sudo -u coletor-olt env COLETOR_DADOS=/opt/coletor-olt/dados .venv/bin/python -m coletor.admin`
  (ou em Configurações → Acesso de admin).
- Só comandos de leitura (`show ...`) e navegação entre views são enviados.
- A primeira conexão grava a chave SSH da OLT em `dados/known_hosts`; se
  ela mudar depois, a conexão é recusada.
- Credenciais ficam só em `olts.toml`, fora do Git.

## API (resumo)

| Método | Caminho | |
|---|---|---|
| GET | `/api/olts` | lista com resumo (ONUs online, alarmes por gravidade, última coleta) |
| GET | `/api/olts/{id}` | detalhe: status do equipamento, portas PON/SFP, faixas de coleta |
| GET | `/api/olts/{id}/diagnostico` | incidentes priorizados |
| GET | `/api/olts/{id}/alarmes/ativos` | alarmes ativos (queda DGi/LOSi/LOFi agrupada) |
| GET | `/api/olts/{id}/alarmes/historico?horas=&porta=&onu_id=&codigo=` | eventos guardados |
| GET | `/api/olts/{id}/onus?porta=&busca=` | ONUs com sinal, classes e alertas |
| GET | `/api/olts/{id}/onus/{porta}/{onu}` | uma ONU |
| POST | `/api/olts/{id}/onus/{porta}/{onu}/atualizar` | lê a ONU na OLT agora |
| POST | `/api/olts/{id}/onus/{porta}/{onu}/portas` | lê só as portas LAN da ONU (offline: última leitura) |
| GET | `/api/olts/{id}/onus/{porta}/{onu}/sinais?horas=` | série histórica |
| POST | `/api/olts/{id}/coletar/{alarmes\|sistema\|onus\|rx_olt}?porta=` | força uma coleta |
| GET/PUT | `/api/parametros` | intervalos, faixas, retenção (PUT só admin) |
| GET | `/api/admin` | se há admin definido e se esta sessão é de admin |
| POST | `/api/admin/entrar` / `/api/admin/sair` | login de admin (cookie `coletor_admin`) |
| PUT | `/api/admin/senha` | troca usuário/senha do admin (pede a senha atual) |

Só admin: `POST /api/olts`, `PUT`/`DELETE /api/olts/{id}`, `GET /api/olts/{id}/cadastro`,
`POST /api/olts/testar` e `PUT /api/parametros` (403 sem o login de admin).

### Integração com o app técnico

Para a tela do cliente no app técnico: o backend dele acha a ONU no Controllr
e pede aqui, pelo serial (igual nos dois sistemas), o que o Controllr não
guarda. Autenticação pelo cabeçalho `X-Servico-Token` (`COLETOR_SERVICO_TOKEN`);
não usa o login do técnico nem o `X-Api-Token`.

| Método | Caminho | |
|---|---|---|
| GET | `/api/integracao/onu?sn=&horas=72` | ONU avaliada, sinais (RX/TX da ONU e RX na OLT), quedas com motivo/hora/duração, eventos, alarmes ativos e situação da PON |
| GET | `/api/integracao/onu?olt=&porta=&onu_id=` | o mesmo, pela posição (`olt` = id ou nome, como o `olt_name` do Controllr) |
| POST | `/api/integracao/onu/atualizar?sn=` | lê só essa ONU na OLT agora e devolve o mesmo conteúdo |
| POST | `/api/integracao/onu/portas?sn=` | portas LAN da ONU (lidas na OLT; offline, a última leitura) |

Se a ONU foi trocada na mesma posição, o histórico começa na troca
(`historico_desde`), para não misturar o sinal do aparelho antigo. Na ZTE, `onu.historico_olt`
traz as últimas entradas e saídas que a própria OLT guarda.

## Versões

Histórico em [CHANGELOG.md](CHANGELOG.md) ([Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/),
[SemVer](https://semver.org/lang/pt-BR/)). A nota de cada release do GitHub é montada a partir dele:

```bash
python tools/notas_release.py 1.6.7            # mostra a nota
python tools/notas_release.py 1.6.7 --aplicar  # grava título e nota na release (gh)
```
