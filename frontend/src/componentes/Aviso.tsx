import { useSyncExternalStore } from 'react'

/** Aviso no rodapé, igual ao do app técnico: some sozinho; com `desfazer`, ganha o botão Desfazer. */
type Item = { id: number; texto: string; tipo: 'info' | 'erro'; desfazer?: () => void }

let itens: Item[] = []
let proximo = 0
const ouvintes = new Set<() => void>()
const mudar = (novos: Item[]) => { itens = novos; ouvintes.forEach(f => f()) }
const fechar = (id: number) => mudar(itens.filter(i => i.id !== id))

export function avisar(texto: string, opcoes: { tipo?: 'info' | 'erro'; desfazer?: () => void } = {}) {
  const id = proximo++
  mudar([...itens, { id, texto, tipo: opcoes.tipo ?? 'info', desfazer: opcoes.desfazer }])
  setTimeout(() => fechar(id), opcoes.desfazer ? 6000 : 3500)
}

export function Avisos() {
  const lista = useSyncExternalStore(f => { ouvintes.add(f); return () => { ouvintes.delete(f) } }, () => itens)
  return (
    <div className="avisos" aria-live="polite">
      {lista.map(i => (
        <div key={i.id} className={`aviso-rodape aviso-${i.tipo}`} role="status">
          <span>{i.texto}</span>
          {i.desfazer && (
            <button type="button" onClick={() => { i.desfazer?.(); fechar(i.id) }}>Desfazer</button>
          )}
        </div>
      ))}
    </div>
  )
}
