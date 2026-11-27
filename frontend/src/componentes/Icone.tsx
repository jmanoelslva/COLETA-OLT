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
