import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { ConfirmDialog } from '../src/platform/ui/ConfirmDialog';
import { Drawer } from '../src/platform/ui/Drawer';

afterEach(cleanup);

describe('Escape with a confirmation over a drawer', () => {
  it('cancels only the confirmation and leaves the drawer open', () => {
    const onClose = vi.fn();
    const onCancel = vi.fn();
    render(
      <>
        <Drawer title="Edit policy" onClose={onClose}>
          <p>form</p>
        </Drawer>
        <ConfirmDialog
          options={{ title: 'Delete policy?', confirmLabel: 'Delete policy', danger: true }}
          onConfirm={() => undefined}
          onCancel={onCancel}
        />
      </>,
    );
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes the drawer when no confirmation is open', () => {
    const onClose = vi.fn();
    render(
      <Drawer title="Edit policy" onClose={onClose}>
        <p>form</p>
      </Drawer>,
    );
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
