import { formatSalary, initials, isValidCnpj, maskCnpj, percent } from '@/lib/format'

describe('format helpers', () => {
  it('validates CNPJ check digits', () => {
    expect(isValidCnpj('11.222.333/0001-81')).toBe(true)
    expect(isValidCnpj('11.222.333/0001-82')).toBe(false)
    expect(isValidCnpj('11111111111111')).toBe(false)
  })

  it('masks CNPJ progressively', () => {
    expect(maskCnpj('11222333000181')).toBe('11.222.333/0001-81')
    expect(maskCnpj('1122')).toBe('11.22')
  })

  it('formats salary ranges, percentages and initials', () => {
    expect(formatSalary(3000, 5000)).toMatch(/3\.000.*5\.000/)
    expect(formatSalary(null, null)).toBe('')
    expect(percent(0.876)).toBe('88%')
    expect(initials('Ana Souza Lima')).toBe('AS')
  })
})
