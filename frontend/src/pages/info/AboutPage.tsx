import { InfoShell } from './InfoShell'

export default function AboutPage() {
  return (
    <InfoShell eyebrow="Sobre a Appliety" title="Conectando habilidades, pessoas e novas possibilidades.">
      <p>
        A Appliety é uma plataforma de recrutamento que aproxima candidatos e empresas pela compatibilidade real entre perfis e vagas.
        Candidatos montam um perfil profissional, publicam na comunidade, conectam-se com outras pessoas e recebem vagas recomendadas.
        Empresas verificadas publicam vagas, acompanham candidaturas e encontram os perfis mais compatíveis para cada posição.
      </p>
      <h2>Como funciona a compatibilidade</h2>
      <p>
        O matching da Appliety combina critérios estruturados (habilidades essenciais e desejáveis, experiência, formação e preferências)
        com similaridade semântica entre textos, usando um modelo de linguagem multilíngue executado localmente. Cada recomendação mostra a
        pontuação de cada critério e o motivo — nunca apenas um número.
      </p>
      <p>
        <strong>A compatibilidade é uma recomendação, não uma decisão.</strong> Nenhuma candidatura é aprovada ou recusada automaticamente, e
        atributos pessoais protegidos (como gênero, raça, religião, idade ou deficiência) não são usados.
      </p>
      <h2>Verificação de empresas</h2>
      <p>
        Ao se cadastrar, a empresa tem o CNPJ consultado em bases públicas (BrasilAPI). O resultado é apenas evidência preliminar:
        a aprovação sempre passa por análise de um administrador, que pode pedir documentos adicionais.
      </p>
      <h2 id="contato">Contato</h2>
      <p>
        A Appliety é um projeto acadêmico desenvolvido como Trabalho de Conclusão de Curso no SENAI. Dúvidas, sugestões ou pedidos sobre
        seus dados pessoais podem ser encaminhados à equipe do projeto pelos canais da instituição. Usuários com conta também podem usar a
        opção <strong>Denunciar</strong> em publicações e vagas para acionar a moderação.
      </p>
    </InfoShell>
  )
}
