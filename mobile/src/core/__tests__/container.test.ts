import { createAppContainer } from '../container';

/** The app shell composes independent feature modules; any port can be swapped. */
describe('createAppContainer', () => {
  it('wires each feature module with the given overrides', async () => {
    const app = createAppContainer({
      characterRepository: {
        getAll: async () => [
          {
            id: 'nova',
            name: 'Nova',
            tagline: '',
            avatarEmoji: '🚀',
            accentColor: '#7C5CFF',
            greeting: 'Hi',
            tags: [],
            tagLabels: {},
            addedAt: 0,
          },
        ],
      },
      chat: { ids: { next: (p) => `${p}1` }, clock: { now: () => 5 } },
    });

    await expect(app.characters.getCharacters.execute()).resolves.toHaveLength(1);

    const chatId = app.chat.useCases.openConversation.execute({ id: 'nova', greeting: 'Hi' });
    expect(app.chat.store.getState().conversations[chatId]?.messages[0]).toMatchObject({ id: 'm_1', text: 'Hi', createdAt: 5 });
  });
});
