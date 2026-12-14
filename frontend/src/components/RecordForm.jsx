import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { getApiError } from '../api/errors.js';

function initialValues(fields, record) {
  return Object.fromEntries(fields.map((field) => {
    let value = record?.[field.name] ?? field.defaultValue ?? '';
    if (value && typeof value === 'object' && value._id) value = value._id;
    if (field.type === 'date' && value) value = new Date(value).toISOString().slice(0, 10);
    return [field.name, String(value)];
  }));
}

function validate(values, fields) {
  const errors = {};
  fields.forEach((field) => {
    const value = values[field.name]?.trim() ?? '';
    if (field.required && !value) errors[field.name] = `${field.label} is required.`;
    if (field.type === 'email' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      errors[field.name] = 'Enter a valid email address.';
    }
    if (field.type === 'url' && value) {
      try {
        const url = new URL(value);
        if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Invalid protocol');
      } catch {
        errors[field.name] = 'Enter a website address starting with http:// or https://.';
      }
    }
    if (field.type === 'number' && value) {
      const number = Number(value);
      if (!Number.isFinite(number)) errors[field.name] = 'Enter a valid number.';
      else if (field.min !== undefined && number < field.min) errors[field.name] = `Value must be at least ${field.min}.`;
      else if (field.max !== undefined && number > field.max) errors[field.name] = `Value must be no more than ${field.max}.`;
    }
  });

  if (values.startDate && values.endDate && values.endDate < values.startDate) {
    errors.endDate = 'End date must be on or after the start date.';
  }
  return errors;
}

function makePayload(values, fields, isEditing) {
  return Object.fromEntries(fields.flatMap((field) => {
    const value = values[field.name]?.trim() ?? '';
    if (!value) {
      if (isEditing && !field.required && ['number', 'date', 'select'].includes(field.type)) {
        return [[field.name, null]];
      }
      return [];
    }
    return [[field.name, field.type === 'number' ? Number(value) : value]];
  }));
}

function optionLabel(resource, record) {
  if (resource === 'contacts') return `${record.firstName} ${record.lastName} · ${record.email}`;
  return record.name || record.domain || 'Company';
}

export default function RecordForm({ config, record, options, onClose, onSave }) {
  const isEditing = Boolean(record);
  const [values, setValues] = useState(() => initialValues(config.fields, record));
  const [fieldErrors, setFieldErrors] = useState({});
  const [requestError, setRequestError] = useState('');
  const [saving, setSaving] = useState(false);
  const dialogRef = useRef(null);
  const closeRef = useRef(onClose);

  useEffect(() => { closeRef.current = onClose; }, [onClose]);

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    const dialog = dialogRef.current;
    const focusable = () => [...dialog.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')];
    focusable()[0]?.focus();

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
      }
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (!items.length) { event.preventDefault(); dialog.focus(); return; }
      if (event.shiftKey && (document.activeElement === items[0] || !dialog.contains(document.activeElement))) {
        event.preventDefault(); items.at(-1).focus();
      } else if (!event.shiftKey && document.activeElement === items.at(-1)) {
        event.preventDefault(); items[0].focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, []);

  const labels = useMemo(() => Object.fromEntries(config.fields.map((field) => [field.name, field.label])), [config.fields]);

  const submit = async (event) => {
    event.preventDefault();
    setRequestError('');
    const validationErrors = validate(values, config.fields);
    setFieldErrors(validationErrors);
    if (Object.keys(validationErrors).length) {
      document.getElementById(Object.keys(validationErrors)[0])?.focus();
      return;
    }

    setSaving(true);
    try {
      await onSave(makePayload(values, config.fields, isEditing));
    } catch (error) {
      const apiError = getApiError(error);
      setRequestError(apiError.fields.length
        ? `${apiError.message} Check: ${apiError.fields.map((field) => labels[field] || field).join(', ')}.`
        : apiError.message);
      setFieldErrors(Object.fromEntries(apiError.fields.map((field) => [field, 'Please check this value.'])));
    } finally {
      setSaving(false);
    }
  };

  const renderField = (field) => {
    const common = {
      id: field.name,
      name: field.name,
      value: values[field.name],
      required: field.required,
      min: field.min,
      max: field.max,
      step: field.step,
      onChange: (event) => setValues((current) => ({ ...current, [field.name]: event.target.value })),
      'aria-invalid': Boolean(fieldErrors[field.name]),
      'aria-describedby': fieldErrors[field.name] ? `${field.name}-error` : undefined,
    };

    if (field.type === 'select') {
      let resourceOptions = field.optionResource ? options[field.optionResource] || [] : null;
      if (resourceOptions && record?.[field.name]) {
        const currentOption = record[field.name];
        const currentId = typeof currentOption === 'object' ? currentOption._id : currentOption;
        if (currentId && !resourceOptions.some((option) => option._id === currentId)) {
          resourceOptions = [currentOption, ...resourceOptions];
        }
      }
      return (
        <select {...common}>
          {(field.emptyLabel || (!field.required && !field.defaultValue)) && <option value="">{field.emptyLabel || 'Choose an option'}</option>}
          {resourceOptions
            ? resourceOptions.map((option) => <option value={option._id} key={option._id}>{optionLabel(field.optionResource, option)}</option>)
            : field.options.map((option) => <option value={option} key={option}>{option.replaceAll('_', ' ')}</option>)}
        </select>
      );
    }
    if (field.type === 'textarea') return <textarea {...common} rows="3" />;
    return <input {...common} type={field.type || 'text'} />;
  };

  return (
    <div className="modal-backdrop" role="presentation">
      <section ref={dialogRef} className="record-modal" role="dialog" aria-modal="true" aria-labelledby="record-form-title" tabIndex="-1">
        <div className="modal-heading">
          <div><span className="eyebrow">{isEditing ? 'UPDATE RECORD' : 'NEW RECORD'}</span><h2 id="record-form-title">{isEditing ? `Edit ${config.singular}` : `Add ${config.singular}`}</h2></div>
          <button className="icon-button" type="button" aria-label="Close form" onClick={onClose} disabled={saving}><X size={19} /></button>
        </div>
        {requestError && <div className="notice notice-error form-error" role="alert">{requestError}</div>}
        <form onSubmit={submit} noValidate>
          <div className="form-grid">
            {config.fields.map((field) => (
              <label className={`form-field${field.wide ? ' form-field-wide' : ''}`} htmlFor={field.name} key={field.name}>
                <span>{field.label}{field.required && <b className="required-mark"> *</b>}</span>
                {renderField(field)}
                {fieldErrors[field.name] && <small className="field-error" id={`${field.name}-error`}>{fieldErrors[field.name]}</small>}
              </label>
            ))}
          </div>
          <div className="modal-actions">
            <button className="button button-secondary" type="button" onClick={onClose} disabled={saving}>Cancel</button>
            <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : isEditing ? 'Save changes' : `Create ${config.singular.toLowerCase()}`}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
