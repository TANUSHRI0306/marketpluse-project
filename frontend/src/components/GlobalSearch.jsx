import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Search, X } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { getApiError } from '../api/errors.js';
import searchApi from '../api/search.js';

const GROUPS = [
  { key: 'companies', label: 'Companies', path: '/companies' },
  { key: 'contacts', label: 'Contacts', path: '/contacts' },
  { key: 'leads', label: 'Leads', path: '/leads' },
  { key: 'campaigns', label: 'Campaigns', path: '/campaigns' },
];

export default function GlobalSearch() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const rootRef = useRef(null);
  const navigate = useNavigate();

  const normalizedQuery = query.trim().replace(/\s+/g, ' ');
  const items = useMemo(() => GROUPS.flatMap((group) => (results?.[group.key] || []).map((item) => ({ ...item, ...group, path: `${group.path}/${item.id}` }))), [results]);

  useEffect(() => {
    if ([...normalizedQuery].length < 2) {
      setResults(null);
      setError('');
      setLoading(false);
      setActiveIndex(-1);
      return undefined;
    }

    setResults(null);
    setError('');
    setLoading(true);
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError('');
      setActiveIndex(-1);
      try {
        const response = await searchApi.search(normalizedQuery, { signal: controller.signal });
        setResults(response.data);
      } catch (requestError) {
        if (!controller.signal.aborted) {
          setResults(null);
          setError(getApiError(requestError).message);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [normalizedQuery]);

  useEffect(() => {
    const closeOutside = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', closeOutside);
    return () => document.removeEventListener('mousedown', closeOutside);
  }, []);

  const chooseResult = (item) => {
    setOpen(false);
    setQuery('');
    setResults(null);
    navigate(item.path);
  };

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    } else if (event.key === 'ArrowDown' && items.length) {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((current) => (current + 1) % items.length);
    } else if (event.key === 'ArrowUp' && items.length) {
      event.preventDefault();
      setActiveIndex((current) => (current <= 0 ? items.length - 1 : current - 1));
    } else if (event.key === 'Enter' && activeIndex >= 0 && items[activeIndex]) {
      event.preventDefault();
      chooseResult(items[activeIndex]);
    }
  };

  const hasResults = GROUPS.some((group) => results?.[group.key]?.length);

  return (
    <div className="global-search" ref={rootRef}>
      <label className="global-search-control" htmlFor="global-search-input">
        <Search size={16} aria-hidden="true" />
        <input
          id="global-search-input"
          type="search"
          value={query}
          placeholder="Search companies, contacts…"
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls="global-search-results"
          aria-activedescendant={activeIndex >= 0 ? `global-search-option-${activeIndex}` : undefined}
          onFocus={() => setOpen(true)}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
          onKeyDown={onKeyDown}
        />
        {query && <button type="button" className="global-search-clear" onClick={() => { setQuery(''); setResults(null); setError(''); setOpen(true); }} aria-label="Clear search"><X size={14} /></button>}
      </label>

      {open && <div className="global-search-popover" id="global-search-results" role="listbox" aria-label="Search results">
        {normalizedQuery.length < 2 && <p className="global-search-message">Enter at least two letters or numbers to search.</p>}
        {normalizedQuery.length >= 2 && loading && <p className="global-search-message" role="status">Searching…</p>}
        {normalizedQuery.length >= 2 && error && <p className="global-search-message global-search-error" role="alert">{error}</p>}
        {normalizedQuery.length >= 2 && !loading && !error && results && !hasResults && <p className="global-search-message">No matching records found.</p>}
        {normalizedQuery.length >= 2 && !loading && !error && GROUPS.map((group) => {
          const groupItems = results?.[group.key] || [];
          if (!groupItems.length) return null;
          return <section className="global-search-group" key={group.key} aria-label={group.label}>
            <h2>{group.label}</h2>
            {groupItems.map((item) => {
              const index = items.findIndex((entry) => entry.key === group.key && entry.id === item.id);
              return <Link
                key={item.id}
                id={`global-search-option-${index}`}
                role="option"
                aria-selected={index === activeIndex}
                className={`global-search-result${index === activeIndex ? ' global-search-result-active' : ''}`}
                to={`/${group.key}/${item.id}`}
                onClick={() => { setOpen(false); setQuery(''); setResults(null); }}
              >
                <span><strong>{item.label}</strong>{item.subtitle && <small>{item.subtitle}</small>}</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>;
            })}
          </section>;
        })}
      </div>}
    </div>
  );
}
