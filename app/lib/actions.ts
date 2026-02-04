'use server';
import { sql, db } from '@vercel/postgres';
import { signIn } from '@/auth';
import { AuthError } from 'next-auth';
import { GameResult, Result, PlayerStats } from './definitions';
import { cookies } from 'next/headers';
import { getUser } from './data';
import bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import { revalidatePath } from 'next/cache';

export async function authenticate(
  prevState: string | undefined,
  formData: FormData,
) {
  try {
    await signIn('credentials', formData);
  } catch (error) {
    if (error instanceof AuthError) {
      switch (error.type) {
        case 'CredentialsSignin':
          return 'Invalid credentials.';
        default:
          return 'Something went wrong.';
      }
    }
    throw error;
  }
}

export async function createAccount(
  prevState: string | undefined,
  formData: FormData,
) {
  const userId = formData.get('userId') as string;
  const name = formData.get('name') as string;
  const password = formData.get('password') as string;
  const bonus_points = Number(formData.get('bonus_points'));
  const ranking_points = Number(formData.get('ranking_points'));
  const start_points = Number(formData.get('start_points'));

  try {
    const credentials = await getUser(userId);
    if (!!credentials) {
      return 'そのユーザIDは既に登録されています';
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const newId = uuidv4();

    await sql`
      INSERT INTO users (Id, Name, userId, Password, bonus_points, ranking_points, start_points)
      VALUES (${newId}, ${name}, ${userId}, ${hashedPassword}, ${bonus_points}, ${ranking_points}, ${start_points})
    `;
  } catch (error) {
    console.error('Database Error:', error);
    return 'アカウントの作成に失敗しました。';
  }

  try {
    await signIn('credentials', formData);
  } catch (error) {
    if (error instanceof AuthError) {
      return 'アカウントは作成されましたが、自動ログインに失敗しました。';
    }
    throw error;
  }
}

export async function updateSettings(
  prevState: string | undefined,
  formData: FormData,
) {
  const name = formData.get('name') as string;
  const ranking_points = Number(formData.get('ranking_points'));
  const start_points = Number(formData.get('start_points'));
  const bonus_points = Number(formData.get('bonus_points'));

  try {
    const userId = cookies().get('user')?.value;
    if (!userId) {
      throw new Error('User not authenticated');
    }

    await sql`
      UPDATE users
      SET
        Name = ${name},
        ranking_points = ${ranking_points},
        start_points = ${start_points},
        bonus_points = ${bonus_points}
      WHERE Id = ${userId}
    `;

    cookies().set('userName', name);
    cookies().set('RANKING_POINTS', String(ranking_points));
    cookies().set('START_POINTS', String(start_points));
    cookies().set('BOUNUS_POINTS', String(bonus_points));

    revalidatePath('/dashboard/configPage');
    return 'success';
  } catch (error) {
    console.error('Database Error:', error);
    return '設定の更新に失敗しました。';
  }
}

export async function createPlayer(formData: FormData) {
  const playerName = formData.get('playerName') as string;

  // playerName の取得が失敗した場合はエラーを返す
  if (!playerName) {
    return {
      message: 'Failed to get playerName.',
    };
  }

  // Insert data into the database
  let success = false;
  let retryCount = 0;
  while (!success && retryCount < 3) {
    try {
      const newId = uuidv4();
      const userId = cookies().get('user')?.value;
      await sql`
        INSERT INTO players (Id, Name, UserId)
        VALUES (${newId},${playerName}, ${userId})
      `;
      success = true; // 成功したらループを抜ける
    } catch (error) {
      console.error('Database Error:', error);
      // リトライロジック
      if (retryCount < 3) {
        console.log(`Retrying registration in 200ms...`);
        await new Promise((resolve) => setTimeout(resolve, 200));
        retryCount++;
      } else {
        // リトライ回数を超えた場合はエラーメッセージを返す
        return {
          message:
            'Database Error: Failed to create player after multiple retries.',
        };
      }
    }
  }
  // リトライが成功した場合
  if (success) {
    return {
      message: 'Player created successfully.',
    };
  } else {
    // このケースは通常発生しないはずですが、念のため
    return {
      message:
        'Database Error: Failed to create player after multiple retries.',
    };
  }
}

export async function updatePlayer(formData: FormData) {
  const id = formData.get('id') as string;
  const newName = formData.get('playerName') as string;
  const deposition = parseInt(formData.get('deposition') as string);

  // playerName の取得が失敗した場合はエラーを返す
  if (!newName) {
    return {
      message: 'Failed to get playerName.',
    };
  }

  // データベースにデータを更新
  try {
    await sql`
      UPDATE players
      SET
        Name = ${newName},
        Deposition = ${deposition}
      WHERE id = ${id}
    `;
  } catch (error) {
    console.error('Database Error:', error);
    return {
      message: 'Database Error: Failed to update player.',
    };
  }
  return {
    message: 'Player updated successfully.',
  };
}

export async function deletePlayer(id: string) {
  try {
    await sql`
      UPDATE players
      SET deleted = true
      WHERE id = ${id}
    `;
    return { message: 'Deleted Player.' };
  } catch (error) {
    console.error('Database Error:', error);
    return { message: 'Database Error: Failed to Delete Player.' };
  }
}

export async function registerGame(
  results: Result[],
  date?: Date,
  retryCount = 0,
) {
  if (!date) {
    date = new Date();
  }
  const options = {
    timeZone: 'Asia/Tokyo',
    hour12: false,
  };
  const japanTimeString = date.toLocaleString('ja-JP', options);

  const userId = cookies().get('user')?.value;
  let success = false;
  while (!success && retryCount < 3) {
    try {
      const newId = uuidv4();
      await sql`
        INSERT INTO games (Id,Date, EastPlayer, EastPlayerScore, SouthPlayer, SouthPlayerScore, WestPlayer, WestPlayerScore, NorthPlayer, NorthPlayerScore,UserId)
        VALUES (
          ${newId},
          ${japanTimeString},
          ${results[0].id},
          ${parseInt(results[0].score as string) * 100},
          ${results[1].id},
          ${parseInt(results[1].score as string) * 100},
          ${results[2].id},
          ${parseInt(results[2].score as string) * 100},
          ${results[3].id},
          ${parseInt(results[3].score as string) * 100},
          ${userId}
          );
      `;
      success = true;
    } catch (error) {
      console.error('Database Error:', error);

      // リトライロジック (間隔200msで固定)
      if (retryCount < 3) {
        console.log(`Retrying registration in 200ms...`);
        await new Promise((resolve) => setTimeout(resolve, 200));
        retryCount++;
      } else {
        return {
          message:
            'Database Error: Failed to register game after multiple retries.',
        };
      }
    }
  }
  return { message: 'Game registered successfully.' };
}

export async function deleteGame(gameResultId: string, retryCount = 0) {
  try {
    // 試合結果をdeletedに変更
    await sql`
      UPDATE games
      SET deleted = true
      WHERE Id = ${gameResultId}
    `;
    return { message: 'Deleted Game.' };
  } catch (error) {
    console.error('Database Error:', error);

    // リトライロジック (間隔200msで固定)
    if (retryCount < 5) {
      console.log(`Retrying registration in 200ms...`);
      await new Promise((resolve) => setTimeout(resolve, 200));
      return deleteGame(gameResultId, retryCount + 1);
    } else {
      return {
        message:
          'Database Error: Failed to register game after multiple retries.',
      };
    }
  }
}
