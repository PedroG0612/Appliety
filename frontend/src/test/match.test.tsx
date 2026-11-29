import { render, screen } from '@testing-library/react'
import { MatchBreakdown } from '@/components/match/Match'
import type { MatchInfo } from '@/types'

const match: MatchInfo = {
  score: 0.82,
  coverage: 0.9,
  summary: 'Boa compatibilidade',
  breakdown: {
    algorithm_version: 'hybrid-1.0',
    dimensions: [
      {
        key: 'skills', label: 'Habilidades técnicas', weight: 0.3, status: 'evaluated', score: 0.9, level: 'forte',
        explanation: '2 de 2 habilidades essenciais',
        details: { matched: ['Python'], partial: [{ skill: 'React', via: 'TypeScript' }], missing_required: ['Docker'], missing_desired: [] },
      },
      { key: 'education', label: 'Formação e certificações', weight: 0.1, status: 'not_applicable', score: null, level: null, explanation: '', details: {} },
      { key: 'preferences', label: 'Preferências do candidato', weight: 0.15, status: 'insufficient', score: null, level: null, explanation: '', details: {} },
    ],
  },
}

describe('MatchBreakdown', () => {
  it('explains every dimension instead of showing only a number', () => {
    render(<MatchBreakdown match={match} />)
    expect(screen.getByText('Compatibilidade de 82%')).toBeInTheDocument()
    expect(screen.getByText(/Habilidades técnicas/)).toBeInTheDocument()
    expect(screen.getByText('Não se aplica a esta vaga')).toBeInTheDocument()
    expect(screen.getByText('Informação insuficiente')).toBeInTheDocument()
    expect(screen.getByText('React (via TypeScript)')).toBeInTheDocument()
    expect(screen.getByText('Docker')).toBeInTheDocument()
    expect(screen.getByText(/não é uma avaliação da capacidade profissional/)).toBeInTheDocument()
  })
})
