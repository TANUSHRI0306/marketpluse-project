import mongoose from 'mongoose';

let connectionAttempt;

export function validateMongoUri(uri) {
  if (!uri?.trim()) {
    throw new Error('MONGODB_URI is missing. Set it in backend/.env.');
  }

  const normalizedUri = uri.trim();
  if (/replace|placeholder|paste[-_ ]?here|<|>/i.test(normalizedUri)) {
    throw new Error('MONGODB_URI is still a placeholder. Add your rotated Atlas URI to backend/.env.');
  }

  if (!/^mongodb(?:\+srv)?:\/\//i.test(normalizedUri)) {
    throw new Error('MONGODB_URI must use mongodb:// or mongodb+srv://.');
  }

  return normalizedUri;
}

export function sanitizeMongoConnectionError(error) {
  if (error?.name === 'MongoServerError' && error.code === 18) {
    return new Error('MongoDB authentication failed. Check the Atlas database user and URI encoding.');
  }
  if (error?.name === 'MongooseServerSelectionError') {
    return new Error('MongoDB could not be reached. Check Atlas Network Access and cluster availability.');
  }
  return new Error('MongoDB connection failed. Check the Atlas database user and connection URI.');
}

export function getDatabaseStatus() {
  switch (mongoose.connection.readyState) {
    case 1:
      return 'connected';
    case 2:
      return 'connecting';
    case 3:
      return 'disconnecting';
    default:
      return 'disconnected';
  }
}

export function connectToDatabase(uri = process.env.MONGODB_URI) {
  if (connectionAttempt) return connectionAttempt;

  const validatedUri = validateMongoUri(uri);
  connectionAttempt = mongoose
    .connect(validatedUri, { serverSelectionTimeoutMS: 5000 })
    .catch((error) => {
      connectionAttempt = undefined;
      throw sanitizeMongoConnectionError(error);
    });

  return connectionAttempt;
}

export async function disconnectFromDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
