import { Ionicons } from '@expo/vector-icons';
import { decode } from 'base64-arraybuffer';
import * as FileSystem from 'expo-file-system/legacy';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';

import {
    Image,
    Pressable,
    ScrollView,
    Text,
    TextInput,
    TouchableOpacity,
    useWindowDimensions,
    View,
} from 'react-native';

import { read, write } from '../lib/attendanceStore';
import { isOffline } from '../lib/network';
import { photoProblem } from '../lib/photoCheck';
import { supabase } from '../lib/supabase';
import { Button } from './AuthUI';
import BottomSheet from './BottomSheet';
import OfflineEmpty from './OfflineEmpty';
import PhotoViewer from './PhotoViewer';
import Toast from './Toast';

export const STATUS = {
    submitted: 'Submitted',
    checked: 'Checked',
    redo: 'Do again',
};

const MAX_PHOTOS = 10;

const bucket = () => supabase.storage.from('submissions');

// ---------- Signed photo URLs ----------

async function signedUrls(inputPaths) {
    const paths = [
        ...new Set(
            (Array.isArray(inputPaths) ? inputPaths : []).filter(
                path => typeof path === 'string' && path.trim().length > 0
            )
        ),
    ];

    if (!paths.length) return {};

    const { data, error } = await bucket().createSignedUrls(paths, 3600);

    if (error) throw error;

    const result = {};

    (data ?? []).forEach((file, index) => {
        if (file?.signedUrl) {
            result[paths[index]] = file.signedUrl;
        }
    });

    return result;
}

// ---------- Offline photo cache ----------

const localPhoto = path =>
    `${FileSystem.cacheDirectory}hw_${path.replace(/\//g, '_')}`;

const downloading = new Set();

async function savePhoto(path, url) {
    if (downloading.has(path)) return;
    downloading.add(path);

    const temp = `${localPhoto(path)}.tmp`;

    try {
        const { status } = await FileSystem.downloadAsync(url, temp);

        if (status === 200) {
            await FileSystem.moveAsync({ from: temp, to: localPhoto(path) });
        }
    } catch {
        // Save na ho saki to agli dafa dobara koshish hogi
    } finally {
        downloading.delete(path);
    }
}

// Phone mein pehle se saved photos
async function localPhotos(inputPaths) {
    const paths = (Array.isArray(inputPaths) ? inputPaths : []).filter(
        path => typeof path === 'string' && path.trim().length > 0
    );
    const result = {};

    await Promise.all(
        paths.map(async path => {
            const info = await FileSystem.getInfoAsync(localPhoto(path));
            if (info.exists) result[path] = info.uri;
        })
    );

    return result;
}

// Pehle phone wali photo, baqi server se (sirf online)
export async function loadPhotos(paths) {
    const local = await localPhotos(paths);
    const missing = (Array.isArray(paths) ? paths : []).filter(p => !local[p]);

    if (!missing.length || (await isOffline())) return local;

    const urls = await signedUrls(missing);
    Object.entries(urls).forEach(([path, url]) => savePhoto(path, url));

    return { ...local, ...urls };
}

// Offline ke liye photos pehle hi aik aik kar ke save karein
async function prefetchPhotos(paths) {
    const local = await localPhotos(paths);
    const urls = await signedUrls(paths.filter(p => !local[p]));

    for (const [path, url] of Object.entries(urls)) {
        await savePhoto(path, url);
    }
}

// ---------- Convert photo to real JPEG ----------

async function convertPhotoToJpeg(photoUri) {
    if (!photoUri) {
        throw new Error('Photo URI is missing.');
    }

    const context = ImageManipulator.manipulate(photoUri);
    const renderedImage = await context.renderAsync();

    const converted = await renderedImage.saveAsync({
        compress: 0.85,
        format: SaveFormat.JPEG,
    });

    if (!converted?.uri) {
        throw new Error('Could not convert photo to JPEG.');
    }

    const base64 = await FileSystem.readAsStringAsync(converted.uri, {
        encoding: FileSystem.EncodingType.Base64,
    });

    const body = decode(base64);

    if (!body.byteLength) {
        throw new Error('Converted photo is empty.');
    }

    const bytes = new Uint8Array(body);

    const isJpeg =
        bytes.length >= 3 &&
        bytes[0] === 0xff &&
        bytes[1] === 0xd8 &&
        bytes[2] === 0xff;

    if (!isJpeg) {
        throw new Error('Converted image is not a valid JPEG.');
    }

    return {
        uri: converted.uri,
        body,
        size: body.byteLength,
    };
}

// ---------- Photo thumbnails ----------

function Photos({ items = [], onPress }) {
    return (
        <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{
                gap: 10,
                paddingVertical: 8,
            }}
        >
            {items.map((item, index) => (
                <TouchableOpacity
                    key={item.path || index}
                    activeOpacity={0.8}
                    onPress={() => onPress?.(item)}
                    style={{
                        width: 130,
                        height: 170,
                        borderRadius: 12,
                        overflow: 'hidden',
                        backgroundColor: '#1A1A1A',
                        borderWidth: 1,
                        borderColor: '#333',
                    }}
                >
                    <Image
                        source={{ uri: item.uri }}
                        style={{
                            width: '100%',
                            height: '100%',
                        }}
                        resizeMode="contain"
                    />
                </TouchableOpacity>
            ))}
        </ScrollView>
    );
}

// ======================================================
// STUDENT: SUBMIT HOMEWORK
// ======================================================

export function SubmitSheet({
    homework,
    studentId,
    submission,
    onClose,
    onDone,
}) {
    const { height } = useWindowDimensions();

    const [picked, setPicked] = useState([]);
    const [note, setNote] = useState('');
    const [oldUrls, setOldUrls] = useState({});
    const [loadingOldPhotos, setLoadingOldPhotos] = useState(false);
    const [preview, setPreview] = useState(null);
    const [saving, setSaving] = useState(false);
    const [checkingPhoto, setCheckingPhoto] = useState(false);
    const [toast, setToast] = useState(null);

    const showError = message => {
        setToast({
            type: 'error',
            message,
        });
    };

    const locked = submission?.status === 'checked';

    // Load previously submitted photos.
    useEffect(() => {
        let active = true;

        setPicked([]);
        setNote(submission?.note ?? '');
        setOldUrls({});
        setToast(null);

        const paths = Array.isArray(submission?.photo_paths)
            ? submission.photo_paths
            : [];

        if (homework && paths.length) {
            setLoadingOldPhotos(true);

            loadPhotos(paths)
                .then(result => {
                    if (active) setOldUrls(result);
                })
                .catch(error => {
                    if (active) {
                        showError(
                            `Could not load submitted photos: ${error.message}`
                        );
                    }
                })
                .finally(() => {
                    if (active) setLoadingOldPhotos(false);
                });
        } else {
            setLoadingOldPhotos(false);
        }

        return () => {
            active = false;
        };
    }, [homework?.id, submission?.submitted_at]);

    // Pick photos from camera or gallery.
    async function pick(fromCamera) {
        try {
            if (fromCamera) {
                const permission =
                    await ImagePicker.requestCameraPermissionsAsync();

                if (!permission.granted) {
                    return showError(
                        'Camera access is off. Allow it in your phone settings.'
                    );
                }
            }

            const result = fromCamera
                ? await ImagePicker.launchCameraAsync({
                    mediaTypes: ['images'],
                    quality: 1,
                })
                : await ImagePicker.launchImageLibraryAsync({
                    mediaTypes: ['images'],
                    quality: 1,
                    allowsMultipleSelection: true,
                    selectionLimit: MAX_PHOTOS,
                });

            if (result.canceled) return;

            setCheckingPhoto(true);

            const good = [];
            const problems = [];

            for (const [i, asset] of result.assets.entries()) {
                const problem = await photoProblem(asset);

                if (problem) {
                    problems.push(`Photo ${i + 1} ${problem}`);
                } else {
                    good.push(asset);
                }
            }

            setPicked(old => [...old, ...good].slice(0, MAX_PHOTOS));

            if (problems.length) {
                showError(problems.join(' '));
            }
        } catch (error) {
            showError(`Could not get the photo: ${error.message}`);
        } finally {
            setCheckingPhoto(false);
        }
    }

    // Upload homework photos as real JPEG files.
    async function submit() {
        if (!picked.length) {
            return showError('Please add at least one photo of your work.');
        }

        if (!homework?.id || !studentId) {
            return showError('Homework or student information is missing.');
        }

        // Offline ho to server ko kuch na bhejein
        if (await isOffline()) {
            return showError('Internet connection required.');
        }

        setSaving(true);

        const uploaded = [];
        let databaseSaved = false;

        try {
            for (const [i, photo] of picked.entries()) {
                const converted = await convertPhotoToJpeg(photo.uri);

                const path = `${homework.id}/${studentId}/${Date.now()}-${i}.jpg`;

                const { error: uploadError } = await bucket().upload(
                    path,
                    converted.body,
                    {
                        contentType: 'image/jpeg',
                        upsert: false,
                    }
                );

                if (uploadError) throw uploadError;

                uploaded.push(path);

                // Apni bheji hui photo offline bhi dikhe
                await FileSystem.copyAsync({
                    from: converted.uri,
                    to: localPhoto(path),
                }).catch(() => { });
            }

            const { error: saveError } = await supabase
                .from('homework_submissions')
                .upsert(
                    {
                        homework_id: homework.id,
                        student_id: studentId,
                        photo_paths: uploaded,
                        note: note.trim() || null,
                        status: 'submitted',
                        remarks: null,
                    },
                    {
                        onConflict: 'homework_id,student_id',
                    }
                );

            if (saveError) throw saveError;

            databaseSaved = true;

            // Delete old photos only after the new submission is saved.
            const oldPaths = Array.isArray(submission?.photo_paths)
                ? submission.photo_paths.filter(p => !uploaded.includes(p))
                : [];

            if (oldPaths.length) {
                await bucket().remove(oldPaths);
            }

            await onDone('Your homework has been submitted.');
        } catch (error) {
            // Only clean up if database save did not succeed.
            if (!databaseSaved && uploaded.length) {
                await bucket().remove(uploaded);
            }

            showError(`Could not submit: ${error.message}`);
        } finally {
            setSaving(false);
        }
    }

    return (
        <BottomSheet visible={!!homework} onClose={onClose}>
            <Text className="text-xl font-extrabold text-brand">
                {homework?.title}
            </Text>

            <ScrollView
                style={{ maxHeight: height * 0.55 }}
                contentContainerClassName="gap-3"
                keyboardShouldPersistTaps="handled"
            >
                {submission && (
                    <Text className="font-bold text-brand">
                        Status: {STATUS[submission.status]}
                    </Text>
                )}

                {submission?.remarks ? (
                    <Text className="text-brand">
                        Teacher: {submission.remarks}
                    </Text>
                ) : null}

                {submission && (
                    <View className="gap-2">
                        {loadingOldPhotos ? (
                            <Text className="text-muted">
                                Loading submitted photos...
                            </Text>
                        ) : (
                            <>
                                <Photos
                                    items={(
                                        Array.isArray(submission.photo_paths)
                                            ? submission.photo_paths
                                            : []
                                    )
                                        .filter(path => !!oldUrls[path])
                                        .map(path => ({
                                            path,
                                            uri: oldUrls[path],
                                            marks: submission.marks?.[path],
                                        }))}
                                    onPress={setPreview}
                                />

                                {submission.photo_paths?.length > 0 &&
                                    !submission.photo_paths.some(
                                        path => !!oldUrls[path]
                                    ) && (
                                        <Text className="text-red-700">
                                            Submitted photos could not be displayed.
                                        </Text>
                                    )}

                                {!submission.photo_paths?.length && (
                                    <Text className="text-muted">
                                        No photos were saved with this submission.
                                    </Text>
                                )}
                            </>
                        )}
                    </View>
                )}

                {!locked && (
                    <>
                        <Text className="font-semibold text-brand">
                            {submission
                                ? 'Upload new photos (these replace the previous submission)'
                                : 'Photos of your work'}
                        </Text>

                        <Photos
                            items={picked.map((photo, index) => ({
                                path: `picked-${index}`,
                                uri: photo.uri,
                            }))}
                            onPress={setPreview}
                        />

                        {picked.length > 0 && (
                            <Pressable
                                accessibilityRole="button"
                                onPress={() => setPicked([])}
                                className="min-h-[44px] items-center justify-center"
                            >
                                <Text className="font-semibold text-red-700">
                                    Remove photos
                                </Text>
                            </Pressable>
                        )}

                        {checkingPhoto && (
                            <Text className="text-muted">
                                Checking photo...
                            </Text>
                        )}

                        <View className="flex-row gap-3">
                            {[
                                { label: 'Camera', camera: true },
                                { label: 'Gallery', camera: false },
                            ].map(button => (
                                <Pressable
                                    key={button.label}
                                    accessibilityRole="button"
                                    disabled={checkingPhoto || saving}
                                    onPress={() => pick(button.camera)}
                                    className="min-h-[52px] flex-1 flex-row items-center justify-center gap-2 rounded-xl border border-brand/10 bg-white"
                                >
                                    <Ionicons
                                        name={button.camera ? 'camera' : 'images'}
                                        size={20}
                                        color="#0B2E26"
                                    />

                                    <Text className="font-semibold text-brand">
                                        {button.label}
                                    </Text>
                                </Pressable>
                            ))}
                        </View>

                        <TextInput
                            accessibilityLabel="Note for teacher"
                            value={note}
                            onChangeText={setNote}
                            multiline
                            placeholder="Note for teacher (optional)"
                            placeholderTextColor="#8A9B95"
                            className="min-h-[72px] rounded-xl border border-brand/10 bg-white px-4 py-3 text-brand"
                        />
                    </>
                )}
            </ScrollView>

            {!locked && (
                <Button
                    title={submission ? 'Submit again' : 'Submit'}
                    loading={saving || checkingPhoto}
                    onPress={submit}
                />
            )}

            {homework && (
                <Toast toast={toast} onHide={() => setToast(null)} />
            )}

            <PhotoViewer
                uri={preview?.uri}
                marks={preview?.marks}
                onClose={() => setPreview(null)}
            />
        </BottomSheet>
    );
}

// ======================================================
// TEACHER / PRINCIPAL: CHECK HOMEWORK
// ======================================================

export function CheckSheet({ homework, onClose }) {
    const { height } = useWindowDimensions();

    const [students, setStudents] = useState([]);
    const [rows, setRows] = useState({});
    const [open, setOpen] = useState(null);
    const [urls, setUrls] = useState({});
    const [loadingPhotos, setLoadingPhotos] = useState(false);
    const [remarks, setRemarks] = useState('');
    const [marks, setMarks] = useState({});
    const [preview, setPreview] = useState(null);
    const [loading, setLoading] = useState(false);
    const [offline, setOffline] = useState(false); // offline aur cache bhi nahi
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);

    const showError = message => {
        setToast({
            type: 'error',
            message,
        });
    };

    // Load students and homework submissions.
    async function load() {
        const cacheKey = `homework-check:${homework.id}`;

        // Pehle phone mein saved data dikhayen
        const cached = read(cacheKey, null);

        if (cached) {
            setStudents(cached.students);
            setRows(cached.rows);
            setLoading(false);
        }

        // Offline ho to server ko call hi nahi
        const noNet = await isOffline();
        setOffline(noNet && !cached);
        if (noNet) return;

        const [all, subs] = await Promise.all([
            supabase
                .from('students')
                .select('*')
                .eq('class_id', homework.class_id),

            supabase
                .from('homework_submissions')
                .select('*')
                .eq('homework_id', homework.id),
        ]);

        if (all.error || subs.error) {
            // Saved list dikh rahi ho to koi message nahi
            if (cached) return;
            throw all.error || subs.error;
        }

        const list = all.data ?? [];
        const byStudent = Object.fromEntries(
            (subs.data ?? []).map(submission => [
                submission.student_id,
                submission,
            ])
        );

        setStudents(list);
        setRows(byStudent);
        write(cacheKey, { students: list, rows: byStudent });

        // Background mein, screen nahi rukti
        prefetchPhotos(
            (subs.data ?? []).flatMap(s => s.photo_paths ?? [])
        ).catch(() => { });
    }

    useEffect(() => {
        let active = true;

        setStudents([]);
        setRows({});
        setUrls({});
        setOpen(null);
        setToast(null);
        setOffline(false);

        if (!homework) return;

        setLoading(true);

        load()
            .catch(error => {
                if (active) {
                    showError(`Could not load: ${error.message}`);
                }
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [homework?.id]);

    // Open a student's submitted photos.
    async function toggle(id) {
        if (open === id) {
            setOpen(null);
            return;
        }

        const row = rows[id];

        if (!row) return;

        setOpen(id);
        setUrls({});
        setRemarks(row.remarks ?? '');
        setMarks(row.marks ?? {});
        setLoadingPhotos(true);

        try {
            const nextUrls = await loadPhotos(row.photo_paths);
            setUrls(nextUrls);
        } catch (error) {
            showError(`Could not load submitted photos: ${error.message}`);
        } finally {
            setLoadingPhotos(false);
        }
    }

    // Save teacher's checking result.
    async function mark(row, status) {
        const marked = Object.values(marks).some(
            markList => Array.isArray(markList) && markList.length > 0
        );

        if (status === 'redo' && !remarks.trim() && !marked) {
            return showError(
                'Please mark the photo or write what the student should fix.'
            );
        }

        if (await isOffline()) {
            return showError('Internet connection required.');
        }

        setSaving(true);

        try {
            const { data, error } = await supabase
                .from('homework_submissions')
                .update({
                    status,
                    remarks: remarks.trim() || null,
                    marks,
                })
                .eq('id', row.id)
                .eq('submitted_at', row.submitted_at)
                .select('id');

            if (error) throw error;

            await load();

            if (!data?.length) {
                showError('The student sent new work. Please open it again.');
            }

            setOpen(null);
        } catch (error) {
            showError(`Could not save: ${error.message}`);
        } finally {
            setSaving(false);
        }
    }

    return (
        <BottomSheet visible={!!homework} onClose={onClose}>
            <Text className="text-xl font-extrabold text-brand">
                {homework?.title}
            </Text>

            {!offline && (
                <Text className="text-muted">
                    {loading
                        ? 'Loading...'
                        : `${Object.keys(rows).length} of ${students.length} submitted`}
                </Text>
            )}

            <ScrollView
                style={{ maxHeight: height * 0.6 }}
                contentContainerClassName="gap-2"
                keyboardShouldPersistTaps="handled"
            >
                {offline && !students.length && <OfflineEmpty />}

                {students.map(student => {
                    const row = rows[student.id];

                    const late =
                        row &&
                        new Date(row.submitted_at) >
                        new Date(`${homework?.due_date}T23:59:59`);

                    return (
                        <View
                            key={student.id}
                            className="rounded-xl border border-brand/10 bg-white p-3"
                        >
                            <Pressable
                                accessibilityRole="button"
                                disabled={!row}
                                onPress={() => toggle(student.id)}
                                className="min-h-[44px] flex-row items-center justify-between"
                            >
                                <Text className="font-semibold text-brand">
                                    {student.name ??
                                        student.full_name ??
                                        'Student'}
                                </Text>

                                <Text className="text-xs font-bold text-muted">
                                    {row
                                        ? `${STATUS[row.status] ?? row.status}${late ? ' · Late' : ''}`
                                        : 'Not submitted'}
                                </Text>
                            </Pressable>

                            {row && open === student.id && (
                                <View className="gap-3">
                                    {row.note ? (
                                        <Text className="text-brand">
                                            {row.note}
                                        </Text>
                                    ) : null}

                                    {loadingPhotos ? (
                                        <Text className="text-muted">
                                            Loading submitted photos...
                                        </Text>
                                    ) : (
                                        <>
                                            <Photos
                                                items={(
                                                    Array.isArray(row.photo_paths)
                                                        ? row.photo_paths
                                                        : []
                                                )
                                                    .filter(path => !!urls[path])
                                                    .map(path => ({
                                                        path,
                                                        uri: urls[path],
                                                        marks: marks[path],
                                                    }))}
                                                onPress={setPreview}
                                            />

                                            {row.photo_paths?.length > 0 &&
                                                !row.photo_paths.some(
                                                    path => !!urls[path]
                                                ) && (
                                                    <Text className="text-red-700">
                                                        Submitted photos could not be displayed.
                                                    </Text>
                                                )}

                                            {!row.photo_paths?.length && (
                                                <Text className="text-muted">
                                                    No photos were saved with this submission.
                                                </Text>
                                            )}
                                        </>
                                    )}

                                    <Text className="text-xs text-muted">
                                        Open a photo to circle mistakes or add text. Marks are sent when you press a button below.
                                    </Text>

                                    <TextInput
                                        accessibilityLabel="Remarks"
                                        value={remarks}
                                        onChangeText={setRemarks}
                                        multiline
                                        placeholder="Remarks"
                                        placeholderTextColor="#8A9B95"
                                        className="min-h-[52px] rounded-xl border border-brand/10 px-4 py-3 text-brand"
                                    />

                                    <Button
                                        title="Mark checked"
                                        loading={saving}
                                        onPress={() => mark(row, 'checked')}
                                    />

                                    <Pressable
                                        accessibilityRole="button"
                                        disabled={saving}
                                        onPress={() => mark(row, 'redo')}
                                        className="min-h-[44px] items-center justify-center"
                                    >
                                        <Text className="font-semibold text-red-700">
                                            Ask to do again
                                        </Text>
                                    </Pressable>
                                </View>
                            )}
                        </View>
                    );
                })}
            </ScrollView>

            {homework && (
                <Toast toast={toast} onHide={() => setToast(null)} />
            )}

            <PhotoViewer
                uri={preview?.uri}
                marks={preview?.marks}
                onSave={list => {
                    if (!preview?.path) return;

                    setMarks(old => ({
                        ...old,
                        [preview.path]: list,
                    }));

                    setPreview(null);
                }}
                onClose={() => setPreview(null)}
            />
        </BottomSheet>
    );
}