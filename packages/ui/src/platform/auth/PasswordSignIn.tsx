import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LogIn } from 'lucide-react';
import { problemText } from '@platform/api/http.util';
import { Field } from '@platform/ui/Field';
import { authApi } from './auth.api';
import { AuthCardHeader } from './AuthCardHeader';
import { replaceSession } from './session.logic';
import type { JSX } from 'react';

/**
 * `basic`: checked by the rabbit-ui server. `rabbitmq` (`brokerAccount`): checked by RabbitMQ,
 * and the session then acts as that broker user.
 */
export function PasswordSignIn({
  brokerAccount = false,
}: {
  brokerAccount?: boolean;
}): JSX.Element {
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const login = useMutation({
    mutationFn: authApi.login,
    onSuccess: (info) => replaceSession(queryClient, info),
  });

  return (
    <form
      className="auth-card"
      onSubmit={(event) => {
        event.preventDefault();
        login.mutate({ username, password });
      }}
    >
      <AuthCardHeader />
      <Field
        label="Username"
        hint={
          brokerAccount &&
          'Your RabbitMQ user. It needs the management, monitoring or administrator tag.'
        }
      >
        <input
          className="input"
          name="username"
          autoComplete="username"
          autoFocus
          required
          value={username}
          onChange={(event) => setUsername(event.target.value)}
        />
      </Field>
      <Field label="Password">
        <input
          className="input"
          type="password"
          name="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </Field>
      {login.isError && (
        <p className="field__error" role="alert">
          {problemText(login.error)}
        </p>
      )}
      <button className="btn btn--primary auth-card__submit" disabled={login.isPending}>
        <LogIn /> {login.isPending ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}
