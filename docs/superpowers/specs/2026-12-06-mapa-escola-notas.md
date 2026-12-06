# Mapa da escola novo — notas de decisão (parte 3 da reformulação)

Estas são notas reunidas antes do design completo do mapa. O design completo vem depois da base do multiplayer, porque o número de jogadores define o tamanho do mapa.

## Planta (do usuário)

- `mapa/planta-terreo.png`: térreo, 64 × 64 m.
- `mapa/planta-andar-1.png`: andar de cima, cerca de 3.168 m².

**Térreo.** Um anel de salas em volta de um corredor que contorna o pátio central. O pátio tem entradas ao norte e ao sul.
- **Norte:** escada no canto noroeste, Depósito, entrada com porta (saída norte, amarela na planta), Salão.
- **Oeste:** Sala dos Professores ×2, Banheiro ×2 (no canto sudoeste).
- **Leste:** Sala de Aula ×2, escada no canto sudeste.
- **Sul:** Recepção, Saguão com porta (saída sul, amarela), Enfermaria.

**Andar de cima.**
- **Norte:** escada noroeste, Equipamentos do Laboratório, Laboratório de Química, Reserva da Biblioteca, Biblioteca.
- **Oeste:** Sala de Aula ×2, Banheiro ×2.
- **Leste:** Sala de Aula ×2, escada verde no canto sudeste.
- **Sul:** Sala de Música, vão sobre o Saguão (pé-direito duplo), Vestiário.
- O pátio é vazado.

**CT, a "Construção Torta".** Uma torre no canto sudeste do pátio, com uma **escada em espiral** por dentro que liga ao 2º andar. É uma peça nova no motor: hoje só existe a rampa reta de 8 × 2.

**Escada verde ("2nd/3rd floor").** É a subida para um **3º andar futuro**. Ela fica desenhada, mas bloqueada até esse andar existir. *(Suposição do Claude, aceita pelo usuário.)*

## Tamanhos (opção b: a mesma planta, com alas fechadas)

O tamanho depende de quantos humanos jogam: 4 humanos usam o grande, 2 ou 3 o médio, 1 o pequeno. Pode haver 1 ou 2 killers.

| Tamanho | Aberto |
|---|---|
| **Grande** | Tudo: os dois andares e a torre. |
| **Médio** | O térreo inteiro. No andar de cima, só as alas oeste e sul (salas de aula, banheiros, Sala de Música, Vestiário). A escada noroeste fica aberta. A ala norte (laboratórios e biblioteca) e a ala leste ficam bloqueadas. Cerca de 60% da área. |
| **Pequeno** | Só o térreo. As escadas e a torre ficam bloqueadas, e o Salão e a ala leste (salas de aula) também. O jogo fica no anel oeste/sul e no pátio. |

**Bloqueio.** Uma ala fechada aparece como entulho, barricada pregada ou porta acorrentada. Dá para ver que ali tem mais escola, sem parecer parede invisível.

## Outros pedidos para esta parte

- O Claude monta a planta usando o próprio editor de mapas. Antes, o editor é revisado, porque tem partes mal planejadas.
- O usuário posiciona os objetos.
- O mapa ganha variações que acrescentam coisas.
