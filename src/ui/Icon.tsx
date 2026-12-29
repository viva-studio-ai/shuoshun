import icons from './icons.json'

export function Icon({ name, label }: { name: string; label?: string }) {
  const body = (icons as Record<string, string>)[name]
  return <svg className="ic" viewBox="0 0 256 256" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} dangerouslySetInnerHTML={{ __html: body ?? '' }} />
}
