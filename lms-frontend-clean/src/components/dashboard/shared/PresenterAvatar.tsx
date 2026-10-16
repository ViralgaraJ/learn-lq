import { Avatar, type AvatarProps } from '@/components/ui';
import type { Presenter } from '@/data/presenters';
import { cn } from '@/lib/utils';

/** A presenter's photo (round), or their initials when there's none. Used wherever presenters appear. */
export function PresenterAvatar({ presenter, className, tone = 'amber', ...props }:
  { presenter: Pick<Presenter, 'name' | 'photoUrl'> } & Omit<AvatarProps, 'name' | 'src'>) {
  return <Avatar name={presenter.name} src={presenter.photoUrl} tone={tone} className={cn('rounded-full', className)} {...props} />;
}
