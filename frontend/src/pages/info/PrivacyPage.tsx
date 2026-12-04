import { InfoShell } from './InfoShell'

export default function PrivacyPage() {
  return (
    <InfoShell eyebrow="LGPD" title="Política de privacidade">
      <p>Esta política explica quais dados a Appliety trata, para quê e quais são os seus direitos, em linha com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018).</p>
      <h2>Dados que tratamos</h2>
      <ul>
        <li><strong>Conta:</strong> e-mail, senha (armazenada apenas como hash) e tipo de conta.</li>
        <li><strong>Perfil profissional:</strong> nome, foto, título, localização, sobre, habilidades, experiências, formação, certificações, idiomas, interesses e preferências de trabalho que você informar.</li>
        <li><strong>Currículo:</strong> arquivo PDF guardado em armazenamento privado. Só você e as empresas para as quais você se candidatou podem acessá-lo, por links temporários.</li>
        <li><strong>Empresas:</strong> dados cadastrais, CNPJ, dados públicos obtidos na BrasilAPI e documentos de verificação (sempre privados).</li>
        <li><strong>Uso da plataforma:</strong> publicações, comentários, curtidas, conexões, mensagens, candidaturas e notificações.</li>
        <li><strong>LinkedIn (opcional):</strong> se você conectar sua conta do LinkedIn, guardamos seu identificador e nome no LinkedIn e uma chave de acesso criptografada, válida por até 60 dias. Ela é usada só para publicar no LinkedIn os posts em que você marcar essa opção. Não lemos seu feed, contatos nem mensagens do LinkedIn.</li>
      </ul>
      <p>Não coletamos dados sensíveis como origem racial, religião, opinião política, saúde, vida sexual, gênero ou deficiência, e eles não fazem parte do sistema de recomendação.</p>
      <h2>Finalidades</h2>
      <ul>
        <li>Operar a plataforma (conta, perfil, vagas, candidaturas, mensagens e comunidade).</li>
        <li>Gerar recomendações explicáveis de vagas e candidatos a partir de informações profissionais.</li>
        <li>Verificar empresas e prevenir fraudes; moderar conteúdo denunciado.</li>
      </ul>
      <h2>Seus controles</h2>
      <ul>
        <li>Definir quem vê seu perfil (todos, conexões ou somente você).</li>
        <li>Escolher se empresas podem encontrar seu perfil nas recomendações.</li>
        <li>Editar ou remover qualquer informação do perfil e o currículo a qualquer momento.</li>
        <li>Conectar ou desconectar sua conta do LinkedIn em Configurações. Ao desconectar, apagamos a chave de acesso e os dados do LinkedIn que guardamos.</li>
        <li>Excluir sua conta em Configurações — o perfil, arquivos e dados associados são removidos.</li>
      </ul>
      <h2>Segurança</h2>
      <p>Senhas são armazenadas com hash, o acesso é controlado por permissões no servidor, arquivos privados nunca têm link público permanente e a comunicação deve usar HTTPS em produção.</p>
      <h2>Compartilhamento</h2>
      <p>Ao se candidatar, seu perfil e currículo ficam visíveis para a empresa responsável pela vaga. Se você marcar “Também publicar no LinkedIn”, o texto daquela publicação é enviado ao LinkedIn e passa a seguir também a política de privacidade do LinkedIn. Não vendemos dados pessoais.</p>
    </InfoShell>
  )
}
