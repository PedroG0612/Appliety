import { InfoShell } from './InfoShell'

export default function TermsPage() {
  return (
    <InfoShell eyebrow="Regras de uso" title="Termos de uso">
      <h2>Contas</h2>
      <p>Você é responsável pelas informações da sua conta e por manter sua senha em sigilo. Contas de empresa devem ser criadas por pessoas autorizadas a representá-las.</p>
      <h2>Conteúdo</h2>
      <p>Publicações, comentários, mensagens e vagas devem ser verdadeiros e respeitosos. Não são permitidos spam, golpes, discriminação, assédio ou conteúdo ilegal. Conteúdos denunciados podem ser ocultados e contas podem ser suspensas pela moderação.</p>
      <h2>Vagas e candidaturas</h2>
      <p>Empresas devem publicar apenas vagas reais. A compatibilidade exibida é uma recomendação informativa; as decisões de contratação são das empresas e nenhuma candidatura é recusada automaticamente.</p>
      <h2>Verificação</h2>
      <p>O selo de empresa verificada só é concedido após análise de um administrador. A consulta automática de CNPJ, sozinha, não verifica uma empresa.</p>
      <h2>Projeto acadêmico</h2>
      <p>A Appliety é um projeto acadêmico. As contas e empresas de demonstração são fictícias e identificadas como tal.</p>
    </InfoShell>
  )
}
