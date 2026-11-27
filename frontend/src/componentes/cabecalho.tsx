import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

/**
 * Cabeçalho do app (barra escura do topo). A tela inicial usa o padrão (marca,
 * usuário, Admin); as outras informam título, subtítulo, para onde volta e uma
 * ação à direita, como num app nativo.
 */
export interface DadosCabecalho {
  titulo: string
  subtitulo?: ReactNode
  voltarPara: string
  voltarRotulo: string
  acao?: ReactNode
}

const Ctx = createContext<{ dados: DadosCabecalho | null; definir: (d: DadosCabecalho | null) => void }>({
  dados: null, definir: () => {},
})

export function ProvedorCabecalho({ children }: { children: ReactNode }) {
  const [dados, definir] = useState<DadosCabecalho | null>(null)
  return <Ctx.Provider value={{ dados, definir }}>{children}</Ctx.Provider>
}

export const useDadosCabecalho = () => useContext(Ctx).dados

/** A tela declara o cabeçalho; ao sair, volta o padrão. `deps` = quando refazer. */
export function useCabecalho(dados: DadosCabecalho, deps: unknown[]) {
  const { definir } = useContext(Ctx)
  useEffect(() => {
    definir(dados)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  useEffect(() => () => definir(null), [definir])
}
