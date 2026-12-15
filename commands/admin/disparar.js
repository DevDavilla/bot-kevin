const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
} = require("discord.js");

const OWNER_LOG_ID = "1551147533454282806";
const SORTEIO_CHANNEL_ID = "1548849786625597591";

const BANNER_URL =
  "https://cdn.discordapp.com/attachments/1541671132632064070/1582470447994380288/Sorteio_de_500_Robux_Neon.png?ex=6b22ddf3&is=6b218c73&hm=6abe64d8bcf45af794f407d2dca27d2186655ba59fc495f03d3a2e54d5912869&";

const getWhitelistIds = () => {
  const whitelistEnv = process.env.WHITELIST_IDS || "";
  return whitelistEnv
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id.length > 0);
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

module.exports = {
  name: "disparar",
  description:
    "Envia anúncio do sorteio de 500 Robux no PV dos membros dos cargos informados.",
  async execute(message, args) {
    // 1. Validação de Whitelist
    const whitelist = getWhitelistIds();

    if (
      !whitelist.includes(message.author.id) &&
      message.author.id !== OWNER_LOG_ID
    ) {
      return message.reply(
        "❌ Apenas membros da Whitelist podem acionar disparos em massa.",
      );
    }

    // 2. Identificação dos Cargos
    const roleMentions = message.mentions.roles;
    const roleIdsFromArgs = args.filter((arg) => /^\d{17,20}$/.test(arg));

    const rolesToTarget = [];

    roleMentions.forEach((role) => {
      if (!rolesToTarget.some((r) => r.id === role.id))
        rolesToTarget.push(role);
    });

    for (const rId of roleIdsFromArgs) {
      const foundRole = message.guild.roles.cache.get(rId);
      if (foundRole && !rolesToTarget.some((r) => r.id === foundRole.id)) {
        rolesToTarget.push(foundRole);
      }
    }

    if (rolesToTarget.length === 0) {
      return message.reply(
        "⚠️ Por favor, informe pelo menos um cargo válido ou menção. Exemplo: `mc!disparar 1550589449082245161 1566521751704178749`",
      );
    }

    // Busca atualizada dos membros
    await message.guild.members.fetch().catch(() => {});

    const uniqueMembersMap = new Map();

    for (const role of rolesToTarget) {
      role.members.forEach((member) => {
        if (!member.user.bot) {
          uniqueMembersMap.set(member.id, member);
        }
      });
    }

    const targetMembersArray = Array.from(uniqueMembersMap.values());

    if (targetMembersArray.length === 0) {
      return message.reply(
        "⚠️ Nenhum membro humano foi encontrado nos cargos informados.",
      );
    }

    const rolesNamesFormatted = rolesToTarget
      .map((r) => `\`@${r.name}\``)
      .join(", ");

    // 3. Embed do Sorteio
    const embedAnuncio = new EmbedBuilder()
      .setTitle("<:00roxo2qnavisos:1556916486398939186> SORTEIO DE 500 ROBUX!")
      .setDescription(
        `<a:00roxo_core2qn:1560755561421873195> **A TALKYNUS E A 2QN ESTÃO JUNTOS NESSA!**\n\n` +
          `É hora de participar! Em comemoração à nossa parceria, preparamos um sorteio especial para vocês!\n\n` +
          `<:00roxo_game2QN:1566935168072028170> **2 GANHADORES — 250 ROBUX PARA CADA!**\n\n` +
          `<:04branco_registro2qn:1568402354037063820> **QUANDO?**\n` +
          `Amanhã, **16/12, às 16h00** (Horário de Brasília).\n\n` +
          `<:00roxo_game2QN:1566935168072028170> **COMO PARTICIPAR?**\n` +
          `Confira todos os requisitos e participe pelo canal oficial:\n\n` +
          `<:01roxo1_setinha2qn:1557534911722684503> <#${SORTEIO_CHANNEL_ID}>\n\n` +
          `<a:01roxo1_heartzin2qn:1560755559685292062> **Não fique de fora. Boa sorte!**`,
      )
      .setColor(0x962dc0)
      .setImage(BANNER_URL)
      .setFooter({
        text: "2qn • meu caráter não tem nada a ver com meu instinto",
      })
      .setTimestamp();

    // 4. Painel de Prévia e Confirmação
    const rowConfirm = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("confirm_disparo")
        .setLabel(
          `Iniciar Disparo (${targetMembersArray.length} membros únicos)`,
        )
        .setStyle(ButtonStyle.Success)
        .setEmoji("🚀"),
      new ButtonBuilder()
        .setCustomId("cancel_disparo")
        .setLabel("Cancelar")
        .setStyle(ButtonStyle.Danger),
    );

    const previewMsg = await message.channel.send({
      content:
        `📋 **PRÉVIA DO DISPARO PARA OS CARGOS:**\n${rolesNamesFormatted}\n` +
        `*(Total de membros únicos: **${targetMembersArray.length}**)*\n\n` +
        `Confirme abaixo se a mensagem está correta antes de iniciar o envio:`,
      embeds: [embedAnuncio],
      components: [rowConfirm],
    });

    const collector = previewMsg.createMessageComponentCollector({
      componentType: ComponentType.Button,
      time: 60000,
    });

    collector.on("collect", async (interaction) => {
      if (interaction.user.id !== message.author.id) {
        return interaction.reply({
          content: "❌ Apenas quem executou o comando pode confirmar.",
          ephemeral: true,
        });
      }

      if (interaction.customId === "cancel_disparo") {
        await interaction.update({
          content: "❌ Disparo cancelado com sucesso.",
          embeds: [],
          components: [],
        });
        return collector.stop();
      }

      if (interaction.customId === "confirm_disparo") {
        await interaction.update({
          content:
            `⏳ **Disparo do sorteio iniciado em segundo plano!** ` +
            `O progresso e relatório final serão enviados no seu PV (<@${OWNER_LOG_ID}>).`,
          components: [],
        });

        collector.stop();

        // 5. Envio em fila
        let successCount = 0;
        let failCount = 0;
        let processed = 0;
        const total = targetMembersArray.length;

        const ownerUser = await message.client.users
          .fetch(OWNER_LOG_ID)
          .catch(() => null);

        if (ownerUser) {
          await ownerUser
            .send(
              `🚀 **DISPARO DO SORTEIO INICIADO**\n` +
                `Alvos: ${rolesNamesFormatted} (${total} membros únicos).`,
            )
            .catch(() => {});
        }

        for (let i = 0; i < targetMembersArray.length; i++) {
          const target = targetMembersArray[i];

          try {
            await target.send({ embeds: [embedAnuncio] });
            successCount++;
          } catch (err) {
            failCount++;
          }

          processed++;

          // Atualização periódica
          if (processed % 50 === 0 && ownerUser) {
            await ownerUser
              .send(
                `📊 **Progresso do Disparo (Sorteio):** \`${processed}/${total}\` ` +
                  `(${Math.round((processed / total) * 100)}%)\n` +
                  `🟢 Sucessos: ${successCount} | 🔴 Falhas/DM Fechada: ${failCount}`,
              )
              .catch(() => {});
          }

          // Delay individual
          const randomDelay = Math.floor(Math.random() * 1500) + 3000;
          await sleep(randomDelay);

          // Pausa por lote
          if (processed % 20 === 0 && processed < total) {
            if (ownerUser) {
              await ownerUser
                .send(
                  `⏳ **Pausa:** Lote de 20 mensagens concluído. Aguardando 2 minutos.`,
                )
                .catch(() => {});
            }

            await sleep(120000);
          }
        }

        // 6. Relatório Final
        if (ownerUser) {
          const reportEmbed = new EmbedBuilder()
            .setTitle("✅ DISPARO DO SORTEIO CONCLUÍDO")
            .setDescription(
              `O envio dos anúncios do sorteio foi finalizado!\n\n` +
                `🎯 **Cargos Alvo:** ${rolesNamesFormatted}\n` +
                `👥 **Total de Membros Únicos:** \`${total}\`\n` +
                `🟢 **Entregues no PV:** \`${successCount}\`\n` +
                `🔴 **DMs Fechadas / Erros:** \`${failCount}\``,
            )
            .setColor(0x00ff00)
            .setTimestamp();

          await ownerUser.send({ embeds: [reportEmbed] }).catch(() => {});
        }
      }
    });

    collector.on("end", async (_, reason) => {
      if (reason === "time") {
        await previewMsg
          .edit({
            content:
              "⏰ Tempo limite de confirmação esgotado. Disparo cancelado.",
            components: [],
          })
          .catch(() => {});
      }
    });
  },
};
