import type { JSX, ReactNode } from 'react';
import { settingsOverview } from '../../server/settings-overview';
import ShellLayout from '../shell/shell-layout';
import { LichessUnlinkedNotice } from './lichess-unlinked-notice';
import { SettingsList } from './settings-list';
import { SETTINGS_FRAME } from './styles';

/**
 * Settings' two panes (#485): from lg the list on the left, beside the open
 * screen; below lg each page is one pane (the list is `/settings` itself).
 * The Lichess notice (R-90) sits above every screen until dismissed.
 * Signed-out visitors go to sign-in, new accounts to onboarding first.
 */
export default async function SettingsLayout({
  children,
}: {
  readonly children: ReactNode;
}): Promise<JSX.Element> {
  const overview = await settingsOverview();
  return (
    <ShellLayout>
      <div className={SETTINGS_FRAME}>
        <div className="hidden lg:block">
          <SettingsList overview={overview} />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          {overview.lichessUnlinked ? <LichessUnlinkedNotice /> : null}
          {children}
        </div>
      </div>
    </ShellLayout>
  );
}
