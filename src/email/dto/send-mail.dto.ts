export class MailDispatcherDto {
  readonly from: string;
  readonly to: string | string[];
  readonly subject: string;
  readonly template?: string;
  readonly variables?: object;
  readonly html?: string;
  readonly text?: string;
  /** The sender name people see; the address stays the same. */
  readonly fromName?: string;
  readonly attachments?: object[];
}
