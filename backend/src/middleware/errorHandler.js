export default function errorHandler(error, _request, response, next) {
  if (response.headersSent) return next(error);

  if (error.name === 'AuthConfigurationError') {
    return response.status(503).json({
      success: false,
      error: { message: 'Authentication is temporarily unavailable.' },
    });
  }

  if (error.type === 'entity.parse.failed') {
    return response.status(400).json({
      success: false,
      error: { message: 'Request body contains invalid JSON.' },
    });
  }

  if (error.type === 'entity.too.large') {
    return response.status(413).json({
      success: false,
      error: { message: 'Request exceeds the allowed upload size.' },
    });
  }

  if (error.name === 'ValidationError') {
    return response.status(400).json({
      success: false,
      error: { message: 'Request validation failed.', fields: Object.keys(error.errors || {}) },
    });
  }

  if (error.name === 'CastError') {
    return response.status(400).json({
      success: false,
      error: { message: 'Request contains an invalid value.', fields: [error.path] },
    });
  }

  if (error.code === 11000) {
    return response.status(409).json({
      success: false,
      error: { message: 'A record with that unique value already exists.' },
    });
  }

  if (
    error.name === 'MongooseServerSelectionError' ||
    (error.name === 'MongooseError' && /buffering timed out/i.test(error.message))
  ) {
    return response.status(503).json({
      success: false,
      error: { message: 'Database is unavailable. Please try again later.' },
    });
  }

  return response.status(500).json({
    success: false,
    error: { message: 'An unexpected server error occurred.' },
  });
}
