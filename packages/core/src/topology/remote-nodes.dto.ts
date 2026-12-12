/** Host and vhost a URI points at; `host` is empty for this broker (`amqp://`, `amqp:///vh`). */
export interface UriPlace {
  host: string;
  vhost: string;
}
