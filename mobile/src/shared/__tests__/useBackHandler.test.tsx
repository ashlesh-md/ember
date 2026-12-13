import { renderHook } from '@testing-library/react-native';
import { BackHandler } from 'react-native';

import { useBackHandler } from '@/shared/ui/useBackHandler';

describe('useBackHandler', () => {
  it('handles back only while active, with the latest callback', async () => {
    const remove = jest.fn();
    let press: (() => boolean | null | undefined) | undefined;
    const add = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_, handler) => {
      press = () => handler({} as never);
      return { remove };
    });
    const first = jest.fn();
    const second = jest.fn();

    const hook = await renderHook(
      ({ active, onBack }: { active: boolean; onBack: () => void }) => useBackHandler(active, onBack),
      {
        initialProps: { active: false, onBack: first },
      },
    );
    expect(add).not.toHaveBeenCalled();

    await hook.rerender({ active: true, onBack: first });
    await hook.rerender({ active: true, onBack: second });
    expect(add).toHaveBeenCalledTimes(1);
    expect(press?.()).toBe(true); // the screen stays
    expect(second).toHaveBeenCalled();
    expect(first).not.toHaveBeenCalled();

    await hook.rerender({ active: false, onBack: second });
    expect(remove).toHaveBeenCalled();
    add.mockRestore();
  });
});
