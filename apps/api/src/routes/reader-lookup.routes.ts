import { Router } from 'express';
import { saveBookReadingAnalytics, getReaderPhonetic, saveReadingTranscript, saveReadingPageSpeech, synchronizePersonalReadingBooks, synchronizeReaderVocabulary, translateReaderText } from '../controllers/reader-lookup.controller.js';
import { requireLearningIdentity } from '../middleware/auth-context.js';

export const readerLookupRouter = Router();
readerLookupRouter.use(requireLearningIdentity);
readerLookupRouter.post('/lookup', translateReaderText);
readerLookupRouter.post('/phonetic', getReaderPhonetic);
readerLookupRouter.post('/vocabulary-synchronize', synchronizeReaderVocabulary);
readerLookupRouter.post('/books-synchronize', synchronizePersonalReadingBooks);
readerLookupRouter.post('/reading-transcripts', saveReadingTranscript);
readerLookupRouter.post('/page-speech', saveReadingPageSpeech);

readerLookupRouter.post('/book-analytics', saveBookReadingAnalytics);
