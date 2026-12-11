import mongoose from "mongoose";

export async function connectDatabase(uri: string): Promise<void> {
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5_000 });
  } catch (error) {
    const errorName = error instanceof Error ? ` (${error.name})` : "";
    throw new Error(`Could not connect to MongoDB${errorName}`, { cause: error });
  }
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}
