import { SessionView } from '../../components/session/SessionView.js'
import { Welcome } from '../../components/session/Welcome.js'
import type { Session } from '../../services/chat/types.js'

export const WorkView = ({
  session,
  streaming,
  siderCollapsed,
}: {
  session: Session | undefined
  streaming: boolean
  siderCollapsed: boolean
}) =>
  session ? (
    <SessionView session={session} streaming={streaming} siderCollapsed={siderCollapsed} />
  ) : (
    <Welcome />
  )
