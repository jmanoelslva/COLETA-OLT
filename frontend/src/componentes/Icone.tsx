/** Ícones de traço (24×24, 2px), no mesmo estilo em todo o app. */
const CAMINHOS = {
  diagnostico: 'M3 12h4l3-8 4 16 3-8h4',
  alarmes: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4',
  historico: 'M12 7v5l3 2M3.5 12a8.5 8.5 0 1 0 2.5-6M3 4v4h4',
  onus: 'M4 14h16v5H4zM8 14V9M16 14V9M7.5 17h.01M11 17h6',
  equipamento: 'M7 7h10v10H7zM9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4',
  erro: 'M12 8v5M12 16.5h.01M10.3 3.9 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  vazio: 'M5 12.5l4 4 10-10',
  atualizar: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  copiar: 'M9 9h11v11H9zM5 15H4V4h11v1',
  editar: 'M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3zM13.5 8.5l2 2',
  rede: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  busca: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  menu: 'M4 7h16M4 12h16M4 17h16',
  config: 'M4 6h9M17 6h3M15 4v4M4 12h3M11 12h9M9 10v4M4 18h11M19 18h1M17 16v4',
  claro: 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  escuro: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
  auto: 'M12 3a9 9 0 1 0 0 18zM12 3a9 9 0 0 1 0 18',
  admin: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  voltar: 'M15 5l-7 7 7 7',
  mais: 'M12 5v14M5 12h14',
  sol: 'M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z',
  texto: 'M4 7V5h16v2M12 5v14M9 19h6',
} as const

export type NomeIcone = keyof typeof CAMINHOS

export function Icone({ nome, tamanho = 22 }: { nome: NomeIcone; tamanho?: number }) {
  return (
    <svg className="icone" width={tamanho} height={tamanho} viewBox="0 0 24 24" aria-hidden="true"
      fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={CAMINHOS[nome]} />
    </svg>
  )
}
